import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { computePeaks, isLosslessCodec, type AudioInfo } from '@aidenlive/scape-core';

export interface Media {
  available: boolean;
  probe(file: string): Promise<AudioInfo | null>;
  peaks(file: string): Promise<number[] | null>;
  transcode(input: string, output: string, target: 'flac' | 'opus' | 'aac' | 'wav'): Promise<void>;
  /** Extract embedded cover art (ID3 APIC, FLAC PICTURE, MP4 covr, …) as a JPEG. False when there is none. */
  artwork(input: string, output: string): Promise<boolean>;
}

function run(cmd: string, args: string[], opts: { input?: Buffer; maxBuffer?: number } = {}): Promise<{ code: number; stdout: Buffer; stderr: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const out: Buffer[] = [];
    let outLen = 0;
    let err = '';
    p.stdout.on('data', (d: Buffer) => {
      outLen += d.length;
      if (opts.maxBuffer && outLen > opts.maxBuffer) { p.kill('SIGKILL'); return; }
      out.push(d);
    });
    p.stderr.on('data', (d: Buffer) => { if (err.length < 64_000) err += d.toString(); });
    p.on('error', reject);
    p.on('close', (code) => resolve({ code: code ?? -1, stdout: Buffer.concat(out), stderr: err }));
    if (opts.input) p.stdin.end(opts.input); else p.stdin.end();
  });
}

export async function createMedia(ffmpeg: string, ffprobe: string): Promise<Media> {
  let available = false;
  try {
    const a = await run(ffmpeg, ['-hide_banner', '-version']);
    const b = await run(ffprobe, ['-hide_banner', '-version']);
    available = a.code === 0 && b.code === 0;
  } catch {
    available = false;
  }

  return {
    available,

    async probe(file) {
      if (!available) return null;
      const r = await run(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file]);
      if (r.code !== 0) return null;
      try {
        const j = JSON.parse(r.stdout.toString());
        const s = (j.streams as Record<string, string>[]).find((x) => x.codec_type === 'audio');
        if (!s) return null;
        const codec = s.codec_name ?? null;
        const bitDepth = Number(s.bits_per_raw_sample || s.bits_per_sample) || (codec?.match(/(\d+)/) ? Number(codec.match(/(\d+)/)![1]) : null);
        const lossless = isLosslessCodec(codec);
        return {
          codec,
          container: j.format?.format_name ?? null,
          sampleRate: Number(s.sample_rate) || null,
          channels: Number(s.channels) || null,
          bitDepth: lossless ? (bitDepth || null) : null,
          bitrate: Number(s.bit_rate || j.format?.bit_rate) || null,
          duration: Number(s.duration || j.format?.duration) || 0,
          lossless,
        };
      } catch {
        return null;
      }
    },

    async peaks(file) {
      if (!available) return null;
      const r = await run(ffmpeg, ['-v', 'error', '-i', file, '-ac', '1', '-ar', '4000', '-f', 'f32le', '-'], { maxBuffer: 512 * 1024 * 1024 });
      if (r.code !== 0 || r.stdout.length < 4) return null;
      const buf = r.stdout;
      const samples = new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 4));
      return computePeaks([samples]);
    },

    async artwork(input, output) {
      if (!available) return false;
      const r = await run(ffmpeg, [
        '-v', 'error', '-y', '-i', input, '-an', '-map', '0:v:0?', '-frames:v', '1',
        '-vf', "scale='min(1600,iw)':'min(1600,ih)':force_original_aspect_ratio=decrease", '-q:v', '2', '-f', 'image2', '-c:v', 'mjpeg', output,
      ]);
      if (r.code !== 0) return false;
      try { return (await stat(output)).size > 0; } catch { return false; }
    },

    async transcode(input, output, target) {
      if (!available) throw new Error('ffmpeg is not available on this server');
      const codecArgs =
        target === 'flac' ? ['-c:a', 'flac', '-compression_level', '5'] :
        target === 'opus' ? ['-c:a', 'libopus', '-b:a', '256k', '-vbr', 'on', '-f', 'webm'] :
        target === 'aac' ? ['-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', '-f', 'ipod'] :
        ['-c:a', 'pcm_s24le'];
      const r = await run(ffmpeg, ['-v', 'error', '-y', '-i', input, '-map', '0:a:0', '-map_metadata', '-1', ...codecArgs, output]);
      if (r.code !== 0) {
        // libopus may be missing in minimal builds: fall back to the native opus encoder.
        if (target === 'opus') {
          const r2 = await run(ffmpeg, ['-v', 'error', '-y', '-i', input, '-map', '0:a:0', '-c:a', 'opus', '-strict', '-2', '-b:a', '256k', '-ar', '48000', '-f', 'webm', output]);
          if (r2.code === 0) return;
        }
        throw new Error(`ffmpeg failed: ${r.stderr.slice(-400)}`);
      }
    },
  };
}
