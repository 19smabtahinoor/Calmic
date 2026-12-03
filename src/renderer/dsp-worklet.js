// Calmic's own AudioWorklet processors: a pitch shifter (for voice effects) and a de-esser.
// Both work on mono audio and pass the signal through untouched when they have nothing to do.

/**
 * Pitch shifter: two read heads move through a short delay line at a different speed than the
 * write head, and are crossfaded so the jump back to the start of the window is never heard.
 * Latency is about one window (40 ms) while shifting and zero when the ratio is 1.
 */
class PitchShifter extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'ratio', defaultValue: 1, minValue: 0.25, maxValue: 4, automationRate: 'k-rate' }];
  }

  constructor() {
    super();
    this.size = 8192;
    this.buffer = new Float32Array(this.size);
    this.write = 0;
    this.phase = 0;
    this.window = Math.round(sampleRate * 0.04);
  }

  read(delay) {
    const pos = this.write - delay;
    const i = Math.floor(pos);
    const frac = pos - i;
    const a = this.buffer[(i + this.size) & (this.size - 1)];
    const b = this.buffer[(i + 1 + this.size) & (this.size - 1)];
    return a + (b - a) * frac;
  }

  process(inputs, outputs, params) {
    const input = inputs[0][0];
    const output = outputs[0][0];
    if (!output) return true;
    if (!input) {
      output.fill(0);
      return true;
    }
    const ratio = params.ratio[0];
    const W = this.window;
    const step = (1 - ratio) / W;

    for (let n = 0; n < input.length; n++) {
      this.buffer[this.write] = input[n];
      if (Math.abs(ratio - 1) < 1e-3) {
        output[n] = input[n];
      } else {
        this.phase += step;
        this.phase -= Math.floor(this.phase);
        const p2 = (this.phase + 0.5) % 1;
        const g1 = Math.sin(Math.PI * this.phase);
        const g2 = Math.sin(Math.PI * p2);
        output[n] = this.read(this.phase * W + 2) * g1 + this.read(p2 * W + 2) * g2;
      }
      this.write = (this.write + 1) & (this.size - 1);
    }
    return true;
  }
}

/**
 * De-esser: splits the voice at about 5.5 kHz and turns the top band down only while "s" and
 * "sh" sounds dominate it. With amount 0 the two bands add back up to the exact input.
 */
class DeEsser extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'amount', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }];
  }

  constructor() {
    super();
    const rc = 1 / (2 * Math.PI * 5500);
    const dt = 1 / sampleRate;
    this.a = rc / (rc + dt);
    this.prevX = 0;
    this.prevHp = 0;
    this.envHi = 0;
    this.envAll = 0;
    this.gain = 1;
    this.release = Math.exp(-1 / (sampleRate * 0.06));
    this.attack = Math.exp(-1 / (sampleRate * 0.002));
  }

  process(inputs, outputs, params) {
    const input = inputs[0][0];
    const output = outputs[0][0];
    if (!output) return true;
    if (!input) {
      output.fill(0);
      return true;
    }
    const amount = params.amount[0];
    for (let n = 0; n < input.length; n++) {
      const x = input[n];
      const hp = this.a * (this.prevHp + x - this.prevX);
      this.prevX = x;
      this.prevHp = hp;
      const lp = x - hp;
      if (amount <= 0) {
        output[n] = x;
        continue;
      }
      const ah = Math.abs(hp);
      const ax = Math.abs(x);
      this.envHi = ah > this.envHi ? ah + (this.envHi - ah) * this.attack : this.envHi * this.release;
      this.envAll = ax > this.envAll ? ax + (this.envAll - ax) * this.attack : this.envAll * this.release;
      // How much of the energy sits in the top band, ignoring near-silence.
      const share = this.envAll > 0.003 ? this.envHi / this.envAll : 0;
      const over = Math.min(1, Math.max(0, (share - 0.3) / 0.35));
      const target = 1 - amount * 0.85 * over;
      this.gain += (target - this.gain) * (target < this.gain ? 0.02 : 0.002);
      output[n] = lp + hp * this.gain;
    }
    return true;
  }
}

registerProcessor('calmic-pitch', PitchShifter);
registerProcessor('calmic-deesser', DeEsser);
