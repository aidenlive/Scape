/* global registerProcessor, AudioWorkletProcessor, currentFrame, sampleRate */
/**
 * Lossless capture: forwards raw input PCM blocks to the main thread and
 * reports peak levels for metering. Recording starts/stops via port messages.
 */
class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.recording = false;
    this.batch = [];
    this.batchFrames = 0;
    this.meterFrames = 0;
    this.peak = [0, 0];
    this.port.onmessage = (e) => {
      if (e.data === 'start') { this.recording = true; this.batch = []; this.batchFrames = 0; this.port.postMessage({ type: 'started', time: currentFrame / sampleRate }); }
      if (e.data === 'stop') { this.flush(); this.recording = false; this.port.postMessage({ type: 'stopped' }); }
    };
  }

  flush() {
    if (!this.batch.length) return;
    const chs = this.batch[0].length;
    const out = [];
    for (let c = 0; c < chs; c++) {
      const a = new Float32Array(this.batchFrames);
      let o = 0;
      for (const blk of this.batch) { a.set(blk[c], o); o += blk[c].length; }
      out.push(a);
    }
    this.port.postMessage({ type: 'data', channels: out }, out.map((a) => a.buffer));
    this.batch = [];
    this.batchFrames = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (input && input.length) {
      for (let c = 0; c < Math.min(2, input.length); c++) {
        const ch = input[c];
        let p = this.peak[c];
        for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (a > p) p = a; }
        this.peak[c] = p;
      }
      this.meterFrames += input[0].length;
      if (this.meterFrames >= 2048) {
        this.port.postMessage({ type: 'level', peak: [this.peak[0], input.length > 1 ? this.peak[1] : this.peak[0]] });
        this.peak = [0, 0];
        this.meterFrames = 0;
      }
      if (this.recording) {
        this.batch.push(input.map((ch) => new Float32Array(ch)));
        this.batchFrames += input[0].length;
        if (this.batchFrames >= 16384) this.flush();
      }
    }
    return true;
  }
}

registerProcessor('scape-capture', CaptureProcessor);
