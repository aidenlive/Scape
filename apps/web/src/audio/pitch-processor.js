/* global sampleRate, registerProcessor, AudioWorkletProcessor */
/**
 * Real-time pitch shifter (AudioWorklet).
 *
 * Two crossfaded read taps sweep a modulated delay line at a rate set by the
 * pitch ratio — the classic "rotating tape head" design. Windows are
 * sin²/cos² so the taps always sum to unity gain. Tempo is handled upstream
 * by the media element (preservesPitch), so the two are fully independent.
 */
const BUF = 1 << 17;
const MASK = BUF - 1;

class PitchProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'ratio', defaultValue: 1, minValue: 0.25, maxValue: 4, automationRate: 'k-rate' },
      { name: 'window', defaultValue: 0.07, minValue: 0.02, maxValue: 0.2, automationRate: 'k-rate' },
    ];
  }

  constructor() {
    super();
    this.buffers = [new Float32Array(BUF), new Float32Array(BUF)];
    this.write = 0;
    this.phase = 0;
  }

  read(buf, pos) {
    const i = Math.floor(pos);
    const f = pos - i;
    const a = buf[i & MASK];
    const b = buf[(i + 1) & MASK];
    return a + (b - a) * f;
  }

  process(inputs, outputs, params) {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || !output.length) return true;
    const ratio = params.ratio[0];
    const n = output[0].length;
    const channels = Math.min(2, output.length);

    if (!input || !input.length) {
      for (let c = 0; c < output.length; c++) output[c].fill(0);
      return true;
    }

    // Bypass exactly at unity (bit-transparent, zero latency).
    if (Math.abs(ratio - 1) < 1e-4) {
      for (let c = 0; c < output.length; c++) {
        const src = input[Math.min(c, input.length - 1)];
        output[c].set(src);
        const buf = this.buffers[Math.min(c, 1)];
        for (let i = 0; i < n; i++) buf[(this.write + i) & MASK] = src[i];
      }
      this.write = (this.write + n) & MASK;
      return true;
    }

    const W = Math.max(256, Math.floor(params.window[0] * sampleRate));
    const step = Math.abs(1 - ratio) / W;
    const up = ratio > 1;
    const minDelay = 4;

    for (let i = 0; i < n; i++) {
      const w = this.write;
      for (let c = 0; c < channels; c++) {
        const src = input[Math.min(c, input.length - 1)];
        this.buffers[c][w] = src[i];
      }
      const p0 = this.phase;
      let p1 = p0 + 0.5;
      if (p1 >= 1) p1 -= 1;
      const d0 = (up ? 1 - p0 : p0) * W + minDelay;
      const d1 = (up ? 1 - p1 : p1) * W + minDelay;
      const g0 = Math.sin(Math.PI * p0) ** 2;
      const g1 = Math.sin(Math.PI * p1) ** 2;
      for (let c = 0; c < channels; c++) {
        const buf = this.buffers[c];
        output[c][i] = this.read(buf, w - d0 + BUF) * g0 + this.read(buf, w - d1 + BUF) * g1;
      }
      this.phase += step;
      if (this.phase >= 1) this.phase -= 1;
      this.write = (w + 1) & MASK;
    }
    for (let c = channels; c < output.length; c++) output[c].set(output[0]);
    return true;
  }
}

registerProcessor('scape-pitch', PitchProcessor);
