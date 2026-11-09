/**
 * Lossless WAV encoding and offline rendering helpers.
 */
export type WavFormat = 'wav16' | 'wav24' | 'wav32f';

export function encodeWav(buffer: AudioBuffer | Float32Array[], sampleRate: number, format: WavFormat): Blob {
  const channels: Float32Array[] = Array.isArray(buffer)
    ? buffer
    : Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  const nch = Math.max(1, channels.length);
  const frames = channels[0]?.length ?? 0;
  const bits = format === 'wav16' ? 16 : format === 'wav24' ? 24 : 32;
  const bytesPerSample = bits / 8;
  const blockAlign = nch * bytesPerSample;
  const dataSize = frames * blockAlign;
  const buf = new ArrayBuffer(44 + dataSize);
  const v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF');
  v.setUint32(4, 36 + dataSize, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, format === 'wav32f' ? 3 : 1, true);
  v.setUint16(22, nch, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * blockAlign, true);
  v.setUint16(32, blockAlign, true);
  v.setUint16(34, bits, true);
  str(36, 'data');
  v.setUint32(40, dataSize, true);
  let o = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < nch; c++) {
      const s = channels[Math.min(c, channels.length - 1)]?.[i] ?? 0;
      if (format === 'wav32f') { v.setFloat32(o, s, true); o += 4; continue; }
      const x = Math.max(-1, Math.min(1, s));
      if (format === 'wav16') { v.setInt16(o, x < 0 ? Math.round(x * 0x8000) : Math.round(x * 0x7fff), true); o += 2; }
      else {
        let n = x < 0 ? Math.round(x * 0x800000) : Math.round(x * 0x7fffff);
        if (n < 0) n += 0x1000000;
        v.setUint8(o, n & 0xff); v.setUint8(o + 1, (n >> 8) & 0xff); v.setUint8(o + 2, (n >> 16) & 0xff);
        o += 3;
      }
    }
  }
  return new Blob([buf], { type: 'audio/wav' });
}

/** Map a recording-format setting to a WAV format (FLAC encoding is not available in browsers). */
export function wavFormatFor(setting: string): { format: WavFormat; fellBack: boolean } {
  if (setting === 'wav16') return { format: 'wav16', fellBack: false };
  if (setting === 'wav32f') return { format: 'wav32f', fellBack: false };
  if (setting === 'flac') return { format: 'wav24', fellBack: true };
  return { format: 'wav24', fellBack: false };
}

export function peakOf(channels: Float32Array[]): number {
  let m = 0;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (a > m) m = a; }
  return m;
}

export function bufferChannels(b: AudioBuffer): Float32Array[] {
  return Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c));
}

export function makeBuffer(ctx: BaseAudioContext, channels: Float32Array[], sampleRate: number): AudioBuffer {
  const b = ctx.createBuffer(channels.length, channels[0]?.length || 1, sampleRate);
  channels.forEach((ch, c) => b.copyToChannel(ch as Float32Array<ArrayBuffer>, c));
  return b;
}

export interface EditSpec {
  start: number;
  end: number;
  fadeIn: number;
  fadeOut: number;
  gainDb: number;
  normalize: boolean;
  channels: 'keep' | 'mono' | 'stereo';
}

/** Render a destructive edit of `src` to new channel data (offline, sample accurate). */
export async function renderEdit(src: AudioBuffer, spec: EditSpec): Promise<{ channels: Float32Array[]; sampleRate: number }> {
  const sr = src.sampleRate;
  const start = Math.max(0, Math.min(src.duration, spec.start));
  const end = Math.max(start + 0.01, Math.min(src.duration, spec.end));
  const outCh = spec.channels === 'mono' ? 1 : spec.channels === 'stereo' ? 2 : src.numberOfChannels;
  const frames = Math.max(1, Math.round((end - start) * sr));
  const ctx = new OfflineAudioContext(outCh, frames, sr);
  const node = ctx.createBufferSource();
  node.buffer = src;
  const g = ctx.createGain();
  const len = end - start;
  const fi = Math.min(spec.fadeIn, len / 2);
  const fo = Math.min(spec.fadeOut, len / 2);
  g.gain.setValueAtTime(fi > 0 ? 0 : 1, 0);
  if (fi > 0) g.gain.linearRampToValueAtTime(1, fi);
  if (fo > 0) { g.gain.setValueAtTime(1, len - fo); g.gain.linearRampToValueAtTime(0, len); }
  node.connect(g);
  if (spec.channels === 'mono' && src.numberOfChannels > 1) {
    const m = ctx.createGain();
    m.channelCount = 1;
    m.channelCountMode = 'explicit';
    m.channelInterpretation = 'speakers';
    g.connect(m);
    m.connect(ctx.destination);
  } else g.connect(ctx.destination);
  node.start(0, start, len);
  const out = await ctx.startRendering();
  const channels = bufferChannels(out).map((c) => new Float32Array(c));
  let k = Math.pow(10, spec.gainDb / 20);
  if (spec.normalize) {
    const p = peakOf(channels);
    if (p > 0) k = Math.pow(10, -1 / 20) / p;
  }
  if (k !== 1) for (const ch of channels) for (let i = 0; i < ch.length; i++) ch[i] *= k;
  return { channels, sampleRate: sr };
}
