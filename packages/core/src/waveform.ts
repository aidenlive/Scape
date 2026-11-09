/**
 * Waveform peaks: `PEAK_BUCKETS` buckets, each stored as a [min, max] pair in
 * the range -1..1, rounded to 3 decimals. The same function runs in the
 * browser (decoded AudioBuffer) and on the server (ffmpeg f32le PCM).
 */
export const PEAK_BUCKETS = 1200;

export function computePeaks(channels: Float32Array[], buckets = PEAK_BUCKETS): number[] {
  const length = channels[0]?.length ?? 0;
  const out: number[] = new Array(buckets * 2).fill(0);
  if (!length) return out;
  const size = length / buckets;
  for (let b = 0; b < buckets; b++) {
    const start = Math.floor(b * size);
    const end = Math.max(start + 1, Math.floor((b + 1) * size));
    let min = 1;
    let max = -1;
    // stride keeps this O(n) but cheap for long files
    const stride = Math.max(1, Math.floor((end - start) / 512));
    for (let i = start; i < end && i < length; i += stride) {
      let v = 0;
      for (let c = 0; c < channels.length; c++) v += channels[c][i];
      v /= channels.length;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    if (min > max) { min = 0; max = 0; }
    out[b * 2] = round3(min);
    out[b * 2 + 1] = round3(max);
  }
  return normalizePeaks(out);
}

/** Scale peaks so the loudest bucket reaches ±1 (keeps quiet demos readable). */
export function normalizePeaks(peaks: number[]): number[] {
  let m = 0;
  for (const p of peaks) m = Math.max(m, Math.abs(p));
  if (m === 0 || m > 0.98) return peaks;
  const k = 1 / m;
  return peaks.map((p) => round3(p * k));
}

/** Resample peaks to `n` buckets (for drawing at any width). Returns amplitudes 0..1. */
export function resamplePeaks(peaks: number[], n: number): Float32Array {
  const buckets = peaks.length / 2;
  const out = new Float32Array(n);
  if (!buckets) return out;
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i / n) * buckets);
    const b = Math.max(a + 1, Math.floor(((i + 1) / n) * buckets));
    let amp = 0;
    for (let j = a; j < b && j < buckets; j++) {
      const v = Math.max(Math.abs(peaks[j * 2]), Math.abs(peaks[j * 2 + 1]));
      if (v > amp) amp = v;
    }
    out[i] = amp;
  }
  return out;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}
