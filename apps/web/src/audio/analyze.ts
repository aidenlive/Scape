import { computePeaks, formatForFilename, type AudioInfo } from '@aidenlive/scape-core';

/**
 * Client-side analysis so imported audio shows a waveform and accurate
 * duration instantly — even offline, before the upload finishes. The server
 * re-measures with ffmpeg and its numbers take precedence.
 */
const DECODE_LIMIT = 300 * 1024 * 1024;

let ctx: AudioContext | null = null;
function audioCtx(): AudioContext {
  ctx ??= new AudioContext({ latencyHint: 'playback' });
  return ctx;
}

export async function analyzeFile(file: Blob, filename: string): Promise<{ audio: AudioInfo; peaks: number[] | null; decodable: boolean }> {
  const fmt = formatForFilename(filename);
  const header = await readHeader(file);
  const audio: AudioInfo = {
    codec: header.codec ?? fmt?.ext ?? null,
    container: fmt?.ext ?? null,
    sampleRate: header.sampleRate,
    channels: header.channels,
    bitDepth: header.bitDepth,
    bitrate: null,
    duration: header.duration ?? 0,
    lossless: fmt?.lossless ?? false,
  };
  if (file.size > DECODE_LIMIT) return { audio, peaks: null, decodable: true };
  try {
    const buf = await audioCtx().decodeAudioData(await file.arrayBuffer());
    const channels: Float32Array[] = [];
    for (let c = 0; c < buf.numberOfChannels; c++) channels.push(buf.getChannelData(c));
    audio.duration = buf.duration;
    audio.channels ??= buf.numberOfChannels;
    audio.sampleRate ??= buf.sampleRate;
    if (!audio.lossless && audio.duration) audio.bitrate = Math.round((file.size * 8) / audio.duration);
    return { audio, peaks: computePeaks(channels), decodable: true };
  } catch {
    return { audio, peaks: null, decodable: false };
  }
}

export async function decodeToBuffer(data: ArrayBuffer, sampleRate?: number): Promise<AudioBuffer> {
  if (sampleRate) {
    const off = new OfflineAudioContext(2, 1, sampleRate);
    return off.decodeAudioData(data);
  }
  return audioCtx().decodeAudioData(data);
}

interface Header { codec: string | null; sampleRate: number | null; channels: number | null; bitDepth: number | null; duration: number | null }

/** Parse WAV / AIFF / FLAC headers for format facts browsers don't expose. */
async function readHeader(file: Blob): Promise<Header> {
  const out: Header = { codec: null, sampleRate: null, channels: null, bitDepth: null, duration: null };
  const head = new DataView(await file.slice(0, 64 * 1024).arrayBuffer());
  const tag = (o: number) => String.fromCharCode(head.getUint8(o), head.getUint8(o + 1), head.getUint8(o + 2), head.getUint8(o + 3));
  try {
    if (head.byteLength >= 12 && tag(0) === 'RIFF' && tag(8) === 'WAVE') {
      let o = 12;
      let byteRate = 0;
      while (o + 8 <= head.byteLength) {
        const id = tag(o);
        const size = head.getUint32(o + 4, true);
        if (id === 'fmt ') {
          const fmt = head.getUint16(o + 8, true);
          out.channels = head.getUint16(o + 10, true);
          out.sampleRate = head.getUint32(o + 12, true);
          byteRate = head.getUint32(o + 16, true);
          out.bitDepth = head.getUint16(o + 22, true);
          const float = fmt === 3 || (fmt === 0xfffe && size >= 40 && head.getUint16(o + 32, true) === 3);
          out.codec = float ? `pcm_f${out.bitDepth}le` : `pcm_s${out.bitDepth}le`;
        } else if (id === 'data' && byteRate) {
          out.duration = size / byteRate;
          break;
        }
        o += 8 + size + (size % 2);
      }
    } else if (head.byteLength >= 12 && tag(0) === 'FORM' && (tag(8) === 'AIFF' || tag(8) === 'AIFC')) {
      let o = 12;
      while (o + 8 <= head.byteLength) {
        const id = tag(o);
        const size = head.getUint32(o + 4, false);
        if (id === 'COMM') {
          out.channels = head.getUint16(o + 8, false);
          const frames = head.getUint32(o + 10, false);
          out.bitDepth = head.getInt16(o + 14, false);
          out.sampleRate = readExtended(head, o + 16);
          out.duration = out.sampleRate ? frames / out.sampleRate : null;
          out.codec = `pcm_s${out.bitDepth}be`;
          break;
        }
        o += 8 + size + (size % 2);
      }
    } else if (head.byteLength >= 42 && tag(0) === 'fLaC') {
      // STREAMINFO is always the first metadata block.
      const b = (i: number) => head.getUint8(8 + i);
      const sr = (b(10) << 12) | (b(11) << 4) | (b(12) >> 4);
      out.sampleRate = sr;
      out.channels = ((b(12) >> 1) & 0x7) + 1;
      out.bitDepth = (((b(12) & 1) << 4) | (b(13) >> 4)) + 1;
      const total = (b(13) & 0xf) * 2 ** 32 + ((b(14) << 24) >>> 0) + (b(15) << 16) + (b(16) << 8) + b(17);
      out.duration = sr ? total / sr : null;
      out.codec = 'flac';
    }
  } catch { /* partial headers are fine */ }
  return out;
}

function readExtended(v: DataView, o: number): number {
  const exp = ((v.getUint8(o) & 0x7f) << 8) | v.getUint8(o + 1);
  const hi = v.getUint32(o + 2, false);
  const lo = v.getUint32(o + 6, false);
  if (exp === 0 && hi === 0 && lo === 0) return 0;
  return Math.round((hi * 2 ** 32 + lo) * Math.pow(2, exp - 16383 - 63));
}
