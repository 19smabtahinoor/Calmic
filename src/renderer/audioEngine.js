import {
  GtcrnWorkletNode,
  RnnoiseWorkletNode,
  SpeexWorkletNode,
  NoiseGateWorkletNode,
  loadGtcrn,
  loadRnnoise,
  loadSpeex,
} from '../../node_modules/@sapphi-red/web-noise-suppressor/dist/index.js';

const LIB = 'app://bundle/node_modules/@sapphi-red/web-noise-suppressor/dist';
const DSP_WORKLET = 'app://bundle/src/renderer/dsp-worklet.js';
const SAMPLE_RATE = 48000;

/**
 * Noise removal engines, strongest first.
 *  - gtcrn:   modern neural network, removes the most noise (fans, typing, traffic, dogs...)
 *  - rnnoise: classic neural network, very light on CPU
 *  - speex:   DSP based, only for steady background hiss/hum
 */
export const ENGINES = {
  gtcrn: {
    worklet: `${LIB}/gtcrn/workletProcessor.js`,
    load: () => loadGtcrn({ url: `${LIB}/gtcrn.wasm` }),
    create: (ctx, wasmBinary) => new GtcrnWorkletNode(ctx, { maxChannels: 1, wasmBinary }),
  },
  rnnoise: {
    worklet: `${LIB}/rnnoise/workletProcessor.js`,
    load: () => loadRnnoise({ url: `${LIB}/rnnoise.wasm`, simdUrl: `${LIB}/rnnoise_simd.wasm` }),
    create: (ctx, wasmBinary) => new RnnoiseWorkletNode(ctx, { maxChannels: 1, wasmBinary }),
  },
  speex: {
    worklet: `${LIB}/speex/workletProcessor.js`,
    load: () => loadSpeex({ url: `${LIB}/speex.wasm` }),
    create: (ctx, wasmBinary) => new SpeexWorkletNode(ctx, { maxChannels: 1, wasmBinary }),
  },
};

const NOISE_GATE_WORKLET = `${LIB}/noiseGate/workletProcessor.js`;

/** Six-band equaliser, tuned for speech. */
export const EQ_BANDS = [
  { type: 'lowshelf', freq: 80, label: '80' },
  { type: 'peaking', freq: 200, q: 1.1, label: '200' },
  { type: 'peaking', freq: 500, q: 1.1, label: '500' },
  { type: 'peaking', freq: 1500, q: 1.1, label: '1.5k' },
  { type: 'peaking', freq: 4000, q: 1.1, label: '4k' },
  { type: 'highshelf', freq: 10000, label: '10k' },
];

/** Band-limiting for the voice-effect "tone" setting: [low cut, high cut] in Hz. */
export const TONES = {
  full: [20, 20000],
  radio: [350, 4200],
  phone: [300, 3400],
  megaphone: [650, 3000],
};

export const DEFAULT_SETTINGS = {
  inputId: 'default',
  outputId: '',
  engine: 'gtcrn',
  enabled: true,
  gate: false,
  gateThreshold: -50,
  gain: 1,
  monitor: false,
  muted: false,
  inputGain: 0,
  highpass: 80,
  studioOn: true,
  eqOn: true,
  eq: [0, 0, 0, 0, 0, 0],
  comp: { on: false, threshold: -24, ratio: 3, attack: 10, release: 200, makeup: 3 },
  deesser: { on: false, amount: 0.5 },
  limiter: true,
  fx: { on: false, preset: 'natural', pitch: 0, robot: 0, drive: 0, echo: 0, reverb: 0, tone: 'full' },
};

const dbToGain = (db) => Math.pow(10, db / 20);

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.stream = null;
    this.nodes = null;
    this.denoiser = null;
    this.gate = null;
    this.monitorEl = null;
    this.wasmCache = new Map();
    this.loadedWorklets = new Set();
    this.curveDrive = -1;
    this.settings = structuredClone(DEFAULT_SETTINGS);
  }

  get running() {
    return Boolean(this.ctx && this.ctx.state === 'running' && this.stream);
  }

  /** Starts (or restarts) the whole pipeline with the current settings. */
  async start(settings = {}) {
    Object.assign(this.settings, settings);
    await this.stop();

    if (!this.settings.outputId) {
      throw new Error('Choose a virtual audio device as the output first.');
    }

    this.ctx = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: 'interactive' });

    // Raw microphone: browser processing off, the AI model does a better job.
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: this.settings.inputId ? { exact: this.settings.inputId } : undefined,
        channelCount: 1,
        sampleRate: SAMPLE_RATE,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });

    // If the mic is unplugged, report it so the UI can recover.
    for (const track of this.stream.getAudioTracks()) {
      track.addEventListener('ended', () => this.onError?.(new Error('Microphone disconnected.')));
    }

    await this.loadWorklet(DSP_WORKLET);
    this.buildGraph();
    await this.ctx.setSinkId(this.settings.outputId);
    await this.rebuildChain();
    this.applyParams(true);
    await this.setMonitor(this.settings.monitor);
    await this.ctx.resume();
  }

  /**
   * The fixed part of the graph. Only the denoiser and the gate are swapped at run time:
   *
   * mic -> input gain -> low cut -> [denoiser] -> [gate] -> EQ x6 -> de-esser -> compressor
   *     -> makeup -> voice effects (or bypass) -> limiter -> volume -> mute -> virtual device
   */
  buildGraph() {
    const ctx = this.ctx;
    const n = {};
    n.source = ctx.createMediaStreamSource(this.stream);
    n.inputGain = ctx.createGain();
    n.highpass = ctx.createBiquadFilter();
    n.highpass.type = 'highpass';
    n.highpass.Q.value = 0.7;

    n.eq = EQ_BANDS.map((band) => {
      const f = ctx.createBiquadFilter();
      f.type = band.type;
      f.frequency.value = band.freq;
      if (band.q) f.Q.value = band.q;
      return f;
    });
    n.deesser = new AudioWorkletNode(ctx, 'calmic-deesser', { channelCount: 1, channelCountMode: 'explicit' });
    n.comp = ctx.createDynamicsCompressor();
    n.makeup = ctx.createGain();

    // Voice effects, with a parallel bypass so turning them off is instant and click-free.
    n.fxIn = ctx.createGain();
    n.fxBypass = ctx.createGain();
    n.fxWet = ctx.createGain();
    n.pitch = new AudioWorkletNode(ctx, 'calmic-pitch', { channelCount: 1, channelCountMode: 'explicit' });
    n.ringDry = ctx.createGain();
    n.ringMod = ctx.createGain();
    n.ringMod.gain.value = 0;
    n.ringWet = ctx.createGain();
    n.ringOsc = ctx.createOscillator();
    n.ringOsc.frequency.value = 55;
    n.ringOsc.connect(n.ringMod.gain);
    n.ringOsc.start();
    n.ringSum = ctx.createGain();
    n.toneLow = ctx.createBiquadFilter();
    n.toneLow.type = 'highpass';
    n.toneHigh = ctx.createBiquadFilter();
    n.toneHigh.type = 'lowpass';
    n.shaper = ctx.createWaveShaper();
    n.shaper.oversample = '2x';
    n.space = ctx.createGain();
    n.echoDelay = ctx.createDelay(1.5);
    n.echoDelay.delayTime.value = 0.28;
    n.echoFeedback = ctx.createGain();
    n.echoWet = ctx.createGain();
    n.reverb = ctx.createConvolver();
    n.reverb.buffer = makeImpulse(ctx, 2.4);
    n.reverbWet = ctx.createGain();

    n.limiter = ctx.createDynamicsCompressor();
    n.outputGain = ctx.createGain();
    n.mute = ctx.createGain();

    // Meters and taps.
    n.inputAnalyser = ctx.createAnalyser();
    n.outputAnalyser = ctx.createAnalyser();
    // Right after noise removal: the "noise removed" readout must not count EQ or volume.
    n.denoisedAnalyser = ctx.createAnalyser();
    n.denoisedAnalyser.fftSize = 1024;
    for (const a of [n.inputAnalyser, n.outputAnalyser]) {
      a.fftSize = 2048;
      a.smoothingTimeConstant = 0.78;
    }
    n.rawTap = ctx.createMediaStreamDestination();
    n.cleanTap = ctx.createMediaStreamDestination();
    n.monitorDest = ctx.createMediaStreamDestination();

    // Wiring.
    n.source.connect(n.inputGain);
    n.inputGain.connect(n.highpass);
    n.inputGain.connect(n.inputAnalyser);
    n.inputGain.connect(n.rawTap);

    let prev = n.eq[0];
    for (const f of n.eq.slice(1)) {
      prev.connect(f);
      prev = f;
    }
    prev.connect(n.deesser);
    n.deesser.connect(n.comp);
    n.comp.connect(n.makeup);
    n.makeup.connect(n.fxIn);
    n.makeup.connect(n.fxBypass);

    n.fxIn.connect(n.pitch);
    n.pitch.connect(n.ringDry);
    n.pitch.connect(n.ringMod);
    n.ringMod.connect(n.ringWet);
    n.ringDry.connect(n.ringSum);
    n.ringWet.connect(n.ringSum);
    n.ringSum.connect(n.toneLow);
    n.toneLow.connect(n.toneHigh);
    n.toneHigh.connect(n.shaper);
    n.shaper.connect(n.space);
    n.space.connect(n.fxWet);
    n.space.connect(n.echoDelay);
    n.echoDelay.connect(n.echoFeedback);
    n.echoFeedback.connect(n.echoDelay);
    n.echoDelay.connect(n.echoWet);
    n.echoWet.connect(n.fxWet);
    n.space.connect(n.reverb);
    n.reverb.connect(n.reverbWet);
    n.reverbWet.connect(n.fxWet);

    n.fxWet.connect(n.limiter);
    n.fxBypass.connect(n.limiter);
    n.limiter.connect(n.outputGain);
    n.outputGain.connect(n.cleanTap);
    n.outputGain.connect(n.mute);
    n.mute.connect(n.outputAnalyser);
    n.mute.connect(ctx.destination);
    this.nodes = n;
    this.curveDrive = -1;
  }

  async stop() {
    if (this.monitorEl) {
      this.monitorEl.pause();
      this.monitorEl.srcObject = null;
      this.monitorEl = null;
    }
    this.denoiser?.destroy?.();
    this.denoiser = null;
    this.gate = null;
    try {
      this.nodes?.ringOsc.stop();
    } catch {
      /* already stopped */
    }
    this.nodes = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.ctx) {
      await this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.loadedWorklets.clear();
  }

  async loadWorklet(url) {
    if (this.loadedWorklets.has(url)) return;
    await this.ctx.audioWorklet.addModule(url);
    this.loadedWorklets.add(url);
  }

  async getWasm(engineId) {
    if (!this.wasmCache.has(engineId)) {
      this.wasmCache.set(engineId, await ENGINES[engineId].load());
    }
    // Each worklet takes ownership of its copy of the binary.
    return this.wasmCache.get(engineId).slice(0);
  }

  /** low cut -> [denoiser] -> [noise gate] -> first EQ band. Swapped in one step to avoid gaps. */
  async rebuildChain() {
    if (!this.ctx) return;
    const { enabled, engine, gate, gateThreshold } = this.settings;

    let denoiser = null;
    if (enabled) {
      const def = ENGINES[engine] ?? ENGINES.gtcrn;
      await this.loadWorklet(def.worklet);
      denoiser = def.create(this.ctx, await this.getWasm(engine));
    }

    let gateNode = null;
    if (enabled && gate) {
      await this.loadWorklet(NOISE_GATE_WORKLET);
      gateNode = new NoiseGateWorkletNode(this.ctx, {
        openThreshold: gateThreshold,
        closeThreshold: gateThreshold - 6,
        holdMs: 200,
        maxChannels: 1,
      });
    }

    const n = this.nodes;
    const oldDenoiser = this.denoiser;
    for (const node of [n.highpass, this.denoiser, this.gate]) {
      try {
        node?.disconnect();
      } catch {
        /* already disconnected */
      }
    }
    this.denoiser = denoiser;
    this.gate = gateNode;
    const chain = [n.highpass, denoiser, gateNode, n.eq[0]].filter(Boolean);
    for (let i = 0; i < chain.length - 1; i++) chain[i].connect(chain[i + 1]);
    chain[chain.length - 2].connect(n.denoisedAnalyser);
    oldDenoiser?.destroy?.();
  }

  async update(partial) {
    const prev = { ...this.settings };
    Object.assign(this.settings, partial);
    if (!this.ctx) return;

    if (partial.inputId !== undefined && partial.inputId !== prev.inputId) {
      return this.start();
    }
    if (partial.outputId !== undefined && partial.outputId !== prev.outputId) {
      await this.ctx.setSinkId(this.settings.outputId);
    }
    if (partial.monitor !== undefined) {
      await this.setMonitor(this.settings.monitor);
    }
    const chainKeys = ['enabled', 'engine', 'gate', 'gateThreshold'];
    if (chainKeys.some((k) => partial[k] !== undefined && partial[k] !== prev[k])) {
      await this.rebuildChain();
    }
    this.applyParams();
  }

  /** Pushes every slider value into the graph. Cheap, so it runs after any change. */
  applyParams(instant = false) {
    const n = this.nodes;
    if (!n) return;
    const s = this.settings;
    const t = this.ctx.currentTime;
    const set = (param, value, tc = 0.03) => {
      if (instant) param.setValueAtTime(value, t);
      else param.setTargetAtTime(value, t, tc);
    };

    set(n.inputGain.gain, dbToGain(s.inputGain));
    set(n.highpass.frequency, s.highpass > 0 ? s.highpass : 10);
    const studio = s.studioOn !== false;
    n.eq.forEach((f, i) => set(f.gain, studio && s.eqOn ? s.eq[i] || 0 : 0));
    set(n.deesser.parameters.get('amount'), studio && s.deesser.on ? s.deesser.amount : 0);

    const c = { ...s.comp, on: studio && s.comp.on };
    set(n.comp.threshold, c.on ? c.threshold : 0);
    set(n.comp.ratio, c.on ? c.ratio : 1);
    set(n.comp.knee, c.on ? 6 : 0);
    set(n.comp.attack, c.attack / 1000);
    set(n.comp.release, c.release / 1000);
    set(n.makeup.gain, c.on ? dbToGain(c.makeup) : 1);

    const fx = s.fx;
    set(n.fxIn.gain, fx.on ? 1 : 0, 0.02);
    set(n.fxWet.gain, fx.on ? 1 : 0, 0.02);
    set(n.fxBypass.gain, fx.on ? 0 : 1, 0.02);
    set(n.pitch.parameters.get('ratio'), fx.on ? Math.pow(2, fx.pitch / 12) : 1, 0.001);
    set(n.ringDry.gain, 1 - fx.robot);
    set(n.ringWet.gain, fx.robot * 1.6);
    const [lo, hi] = TONES[fx.tone] || TONES.full;
    set(n.toneLow.frequency, lo);
    set(n.toneHigh.frequency, hi);
    if (fx.drive !== this.curveDrive) {
      n.shaper.curve = fx.drive > 0 ? driveCurve(fx.drive) : null;
      this.curveDrive = fx.drive;
    }
    set(n.echoFeedback.gain, fx.echo * 0.55);
    set(n.echoWet.gain, fx.echo * 0.6);
    set(n.reverbWet.gain, fx.reverb * 0.9);

    set(n.limiter.threshold, s.limiter ? -1.5 : 0);
    set(n.limiter.ratio, s.limiter ? 20 : 1);
    set(n.limiter.knee, 0);
    set(n.limiter.attack, 0.002);
    set(n.limiter.release, 0.1);

    set(n.outputGain.gain, s.gain);
    set(n.mute.gain, s.muted ? 0 : 1, 0.015);
  }

  /** Lets you hear the processed audio on your speakers/headphones. */
  async setMonitor(on) {
    if (!this.ctx) return;
    const n = this.nodes;
    try {
      n.mute.disconnect(n.monitorDest);
    } catch {
      /* not connected */
    }
    if (this.monitorEl) {
      this.monitorEl.pause();
      this.monitorEl.srcObject = null;
      this.monitorEl = null;
    }
    if (!on) return;
    n.mute.connect(n.monitorDest);
    this.monitorEl = new Audio();
    this.monitorEl.srcObject = n.monitorDest.stream;
    await this.monitorEl.setSinkId('default');
    await this.monitorEl.play();
  }

  /** Records the raw mic and the processed voice side by side, for an A/B check. */
  async recordTest(seconds = 5) {
    if (!this.running) throw new Error('Start Calmic first.');
    const record = (stream) => {
      const rec = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 128000 });
      const chunks = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      const done = new Promise((resolve) => (rec.onstop = () => resolve(new Blob(chunks, { type: 'audio/webm' }))));
      rec.start();
      return { rec, done };
    };
    const raw = record(this.nodes.rawTap.stream);
    const clean = record(this.nodes.cleanTap.stream);
    await new Promise((r) => setTimeout(r, seconds * 1000));
    raw.rec.stop();
    clean.rec.stop();
    return { raw: await raw.done, clean: await clean.done };
  }

  /** Peak and RMS levels (0..1) of the mic and of what the call hears. */
  levels() {
    const n = this.nodes;
    const input = measure(n?.inputAnalyser);
    const output = measure(n?.outputAnalyser);
    const denoised = measure(n?.denoisedAnalyser);
    return {
      input: input.peak,
      output: output.peak,
      inputRms: input.rms,
      denoisedRms: denoised.rms,
      reduction: n ? n.comp.reduction : 0,
    };
  }

  /** Frequency spectra in dB, for the analyser view. */
  spectrum(inBuf, outBuf) {
    if (!this.nodes) return false;
    this.nodes.inputAnalyser.getFloatFrequencyData(inBuf);
    this.nodes.outputAnalyser.getFloatFrequencyData(outBuf);
    return true;
  }

  /** Input-to-output latency of the audio device path, in milliseconds. */
  latencyMs() {
    if (!this.ctx) return null;
    const pitch = this.settings.fx.on && this.settings.fx.pitch !== 0 ? 0.04 : 0;
    return Math.round((this.ctx.baseLatency + (this.ctx.outputLatency || 0) + pitch) * 1000);
  }
}

const meterBuffer = new Float32Array(1024);
function measure(analyser) {
  if (!analyser) return { peak: 0, rms: 0 };
  analyser.getFloatTimeDomainData(meterBuffer);
  let max = 0;
  let sum = 0;
  for (let i = 0; i < meterBuffer.length; i++) {
    const v = meterBuffer[i];
    const a = Math.abs(v);
    if (a > max) max = a;
    sum += v * v;
  }
  return { peak: max, rms: Math.sqrt(sum / meterBuffer.length) };
}

/** Soft saturation, louder drive = more grit. Normalised so the level stays about the same. */
function driveCurve(drive) {
  const k = 1 + drive * 40;
  const curve = new Float32Array(2048);
  const norm = Math.tanh(k);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.tanh(k * x) / norm;
  }
  return curve;
}

/** A synthetic room: decaying noise, darker towards the tail. */
function makeImpulse(ctx, seconds) {
  const length = Math.round(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let lp = 0;
  for (let i = 0; i < length; i++) {
    const t = i / length;
    const k = 0.2 + 0.75 * t;
    lp = lp * k + (Math.random() * 2 - 1) * (1 - k);
    data[i] = lp * Math.pow(1 - t, 3) * 2.2;
  }
  return buffer;
}
