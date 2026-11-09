/** Audio format knowledge shared by server and clients. */

export interface FormatInfo {
  ext: string;
  mime: string;
  label: string;
  lossless: boolean;
}

export const FORMATS: FormatInfo[] = [
  { ext: 'wav', mime: 'audio/wav', label: 'WAV', lossless: true },
  { ext: 'wave', mime: 'audio/wav', label: 'WAV', lossless: true },
  { ext: 'flac', mime: 'audio/flac', label: 'FLAC', lossless: true },
  { ext: 'aif', mime: 'audio/aiff', label: 'AIFF', lossless: true },
  { ext: 'aiff', mime: 'audio/aiff', label: 'AIFF', lossless: true },
  { ext: 'aifc', mime: 'audio/aiff', label: 'AIFF-C', lossless: true },
  { ext: 'alac', mime: 'audio/mp4', label: 'ALAC', lossless: true },
  { ext: 'caf', mime: 'audio/x-caf', label: 'CAF', lossless: true },
  { ext: 'wv', mime: 'audio/x-wavpack', label: 'WavPack', lossless: true },
  { ext: 'ape', mime: 'audio/x-ape', label: "Monkey's Audio", lossless: true },
  { ext: 'mp3', mime: 'audio/mpeg', label: 'MP3', lossless: false },
  { ext: 'm4a', mime: 'audio/mp4', label: 'M4A', lossless: false },
  { ext: 'mp4', mime: 'audio/mp4', label: 'MP4', lossless: false },
  { ext: 'aac', mime: 'audio/aac', label: 'AAC', lossless: false },
  { ext: 'ogg', mime: 'audio/ogg', label: 'Ogg Vorbis', lossless: false },
  { ext: 'oga', mime: 'audio/ogg', label: 'Ogg', lossless: false },
  { ext: 'opus', mime: 'audio/ogg; codecs=opus', label: 'Opus', lossless: false },
  { ext: 'webm', mime: 'audio/webm', label: 'WebM', lossless: false },
  { ext: 'wma', mime: 'audio/x-ms-wma', label: 'WMA', lossless: false },
  { ext: 'amr', mime: 'audio/amr', label: 'AMR', lossless: false },
];

export const AUDIO_EXTENSIONS = FORMATS.map((f) => f.ext);

export const ACCEPT_AUDIO =
  'audio/*,' + AUDIO_EXTENSIONS.map((e) => '.' + e).join(',');

export function extOf(filename: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(filename);
  return m ? m[1].toLowerCase() : '';
}

export function formatForFilename(filename: string): FormatInfo | null {
  const ext = extOf(filename);
  return FORMATS.find((f) => f.ext === ext) ?? null;
}

export function isAudioFilename(filename: string): boolean {
  return formatForFilename(filename) !== null;
}

export function mimeForFilename(filename: string, fallback = 'application/octet-stream'): string {
  return formatForFilename(filename)?.mime ?? fallback;
}

/** Codecs that are lossless when found inside a container (ffprobe codec_name). */
const LOSSLESS_CODECS = new Set([
  'flac', 'alac', 'wavpack', 'ape', 'tta', 'mlp', 'truehd',
  'pcm_s16le', 'pcm_s16be', 'pcm_s24le', 'pcm_s24be', 'pcm_s32le', 'pcm_s32be',
  'pcm_f32le', 'pcm_f32be', 'pcm_f64le', 'pcm_f64be', 'pcm_u8', 'pcm_s8',
]);

export function isLosslessCodec(codec: string | null | undefined): boolean {
  if (!codec) return false;
  return LOSSLESS_CODECS.has(codec) || codec.startsWith('pcm_');
}

/**
 * Codecs every target platform's webview decodes natively. Anything else gets a
 * lossless FLAC playback rendition on the server (originals are always kept).
 */
export const UNIVERSAL_PLAYBACK_CODECS = new Set([
  'mp3', 'aac', 'flac', 'pcm_s16le', 'pcm_s24le', 'pcm_f32le', 'pcm_u8', 'opus', 'vorbis',
]);

export function needsPlaybackRendition(codec: string | null, container: string | null): boolean {
  if (!codec) return true;
  if (!UNIVERSAL_PLAYBACK_CODECS.has(codec)) return true;
  // Opus/Vorbis in Ogg is not decoded by older Safari; webm/ogg get a FLAC copy.
  if ((codec === 'opus' || codec === 'vorbis') && container && /ogg|webm|matroska/.test(container)) return true;
  // 24-bit / float WAV is fine everywhere modern; AIFF container is not (Chrome/Firefox).
  if (container && /aiff/.test(container)) return true;
  return false;
}

export const SEMITONE = Math.pow(2, 1 / 12);

export function semitonesToRatio(semitones: number): number {
  return Math.pow(2, semitones / 12);
}

export function ratioToSemitones(ratio: number): number {
  return 12 * Math.log2(ratio);
}

/** Format seconds as m:ss or h:mm:ss, optionally with tenths. */
export function formatTime(seconds: number, opts: { tenths?: boolean } = {}): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const total = opts.tenths ? Math.floor(seconds * 10) / 10 : Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = opts.tenths ? s.toFixed(1).padStart(4, '0') : String(Math.floor(s)).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Parse "1:23", "1:02:03", "83", "83.5" into seconds. Returns null if invalid. */
export function parseTime(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  const parts = t.split(':');
  if (parts.length > 3 || parts.some((p) => p === '' || isNaN(Number(p)))) return null;
  return parts.reduce((acc, p) => acc * 60 + Number(p), 0);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const v = bytes / Math.pow(1024, i);
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

export function describeAudio(a: {
  codec: string | null; sampleRate: number | null; bitDepth: number | null; channels: number | null; bitrate: number | null; lossless: boolean;
}): string {
  const parts: string[] = [];
  if (a.codec) parts.push(prettyCodec(a.codec));
  if (a.bitDepth && a.lossless) parts.push(`${a.bitDepth}-bit`);
  if (a.sampleRate) parts.push(`${(a.sampleRate / 1000).toFixed(a.sampleRate % 1000 ? 1 : 0)} kHz`);
  if (!a.lossless && a.bitrate) parts.push(`${Math.round(a.bitrate / 1000)} kbps`);
  if (a.channels) parts.push(a.channels === 1 ? 'mono' : a.channels === 2 ? 'stereo' : `${a.channels} ch`);
  return parts.join(' · ');
}

export function prettyCodec(codec: string): string {
  if (codec.startsWith('pcm_')) return codec.includes('f32') || codec.includes('f64') ? 'PCM float' : 'PCM';
  const map: Record<string, string> = {
    flac: 'FLAC', alac: 'ALAC', mp3: 'MP3', aac: 'AAC', opus: 'Opus', vorbis: 'Vorbis',
    wavpack: 'WavPack', ape: 'APE', wmav2: 'WMA', amr_nb: 'AMR',
  };
  return map[codec] ?? codec.toUpperCase();
}
