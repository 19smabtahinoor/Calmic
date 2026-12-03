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

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.stream = null;
    this.source = null;
    this.denoiser = null;
    this.gate = null;
    this.outputGain = null;
    this.inputAnalyser = null;
    this.outputAnalyser = null;
    this.monitorDest = null;
    this.monitorEl = null;
    this.wasmCache = new Map();
    this.loadedWorklets = new Set();

    this.settings = {
      inputId: 'default',
      outputId: '',
      engine: 'gtcrn',
      enabled: true,
      gate: false,
      gateThreshold: -50,
      gain: 1,
      monitor: false,
    };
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

    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.inputAnalyser = this.ctx.createAnalyser();
    this.inputAnalyser.fftSize = 1024;
    this.outputAnalyser = this.ctx.createAnalyser();
    this.outputAnalyser.fftSize = 1024;
    this.outputGain = this.ctx.createGain();
    this.outputGain.gain.value = this.settings.gain;
    this.monitorDest = this.ctx.createMediaStreamDestination();

    this.source.connect(this.inputAnalyser);
    this.outputGain.connect(this.outputAnalyser);
    this.outputGain.connect(this.ctx.destination);

    await this.ctx.setSinkId(this.settings.outputId);
    await this.rebuildChain();
    await this.setMonitor(this.settings.monitor);
    await this.ctx.resume();
  }

  async stop() {
    this.disconnectChain();
    this.denoiser?.destroy?.();
    this.denoiser = null;
    this.gate = null;
    if (this.monitorEl) {
      this.monitorEl.pause();
      this.monitorEl.srcObject = null;
      this.monitorEl = null;
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.ctx) {
      await this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.loadedWorklets.clear();
  }

  disconnectChain() {
    for (const node of [this.source, this.denoiser, this.gate]) {
      try {
        node?.disconnect();
      } catch {
        /* already disconnected */
      }
    }
    // The input meter tap is always needed.
    if (this.source && this.inputAnalyser) this.source.connect(this.inputAnalyser);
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

  /** source -> [denoiser] -> [noise gate] -> output gain -> virtual device */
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

    // Swap the old chain for the new one in a single step to avoid gaps.
    const oldDenoiser = this.denoiser;
    this.disconnectChain();
    this.denoiser = denoiser;
    this.gate = gateNode;

    const chain = [this.source, denoiser, gateNode, this.outputGain].filter(Boolean);
    for (let i = 0; i < chain.length - 1; i++) chain[i].connect(chain[i + 1]);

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
    if (partial.gain !== undefined) {
      this.outputGain.gain.setTargetAtTime(this.settings.gain, this.ctx.currentTime, 0.02);
    }
    if (partial.monitor !== undefined) {
      await this.setMonitor(this.settings.monitor);
    }
    const chainKeys = ['enabled', 'engine', 'gate', 'gateThreshold'];
    if (chainKeys.some((k) => partial[k] !== undefined && partial[k] !== prev[k])) {
      await this.rebuildChain();
    }
  }

  /** Lets you hear the cleaned audio on your speakers/headphones. */
  async setMonitor(on) {
    if (!this.ctx) return;
    try {
      this.outputGain.disconnect(this.monitorDest);
    } catch {
      /* not connected */
    }
    if (this.monitorEl) {
      this.monitorEl.pause();
      this.monitorEl.srcObject = null;
      this.monitorEl = null;
    }
    if (!on) return;
    this.outputGain.connect(this.monitorDest);
    this.monitorEl = new Audio();
    this.monitorEl.srcObject = this.monitorDest.stream;
    await this.monitorEl.setSinkId('default');
    await this.monitorEl.play();
  }

  /** Peak and RMS levels (0..1) of the raw mic and of the cleaned output. */
  levels() {
    const input = measure(this.inputAnalyser);
    const output = measure(this.outputAnalyser);
    // Undo the output volume so the comparison is about noise, not loudness.
    const gain = this.settings.gain || 1;
    return {
      input: input.peak,
      output: output.peak,
      inputRms: input.rms,
      outputRms: output.rms / gain,
    };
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
