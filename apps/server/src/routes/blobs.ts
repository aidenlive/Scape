import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { extOf, mimeForFilename, needsPlaybackRendition, uuid, type AudioInfo, type UploadResponse, type StreamUrlResponse } from '@aidenlive/scape-core';
import type { Ctx } from '../context.ts';
import { CHUNK_SIZE, readToken, signToken } from '../crypto.ts';
import type { BlobRow } from '../storage.ts';
import { embeddedArtwork } from '../artwork.ts';
import { HttpError, bad, contentDisposition, forbidden, notFound, requireUser, str } from '../http.ts';

const IMAGE_MAX = 25 * 1024 * 1024;
const PART_MAX = 64 * 1024 * 1024;

interface UploadRow { id: string; user_id: string; blob_id: string; filename: string; mime: string; size: number; received: number; kind: string; created_at: number }

export function blobRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, storage, media } = ctx;

  // Raw binary bodies are streamed straight into the encrypted store.
  app.addContentTypeParser(['application/octet-stream', 'audio/*', 'image/*'], (_req, payload, done) => done(null, payload));

  // ------------------------------------------------------ resumable uploads
  app.post('/api/uploads', async (req) => {
    const user = requireUser(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const filename = str(b.filename, 'filename', { max: 255 });
    const size = Number(b.size);
    const kind = b.kind === 'image' ? 'image' : 'audio';
    if (!Number.isFinite(size) || size <= 0) throw bad('size is required');
    if (size > (kind === 'image' ? IMAGE_MAX : ctx.cfg.maxUploadBytes)) throw new HttpError(413, 'too_large', 'This file is larger than the server allows.');
    const mime = typeof b.mime === 'string' && b.mime ? b.mime : mimeForFilename(filename);
    const blobId = uuid();
    await storage.create({ id: blobId, ownerId: user.id, kind, filename, mime });
    const id = uuid();
    db.run('INSERT INTO uploads (id,user_id,blob_id,filename,mime,size,received,kind,created_at) VALUES (?,?,?,?,?,?,0,?,?)', id, user.id, blobId, filename, mime, size, kind, Date.now());
    return { uploadId: id, blobId, chunkSize: CHUNK_SIZE, received: 0 };
  });

  const getUpload = (req: FastifyRequest): UploadRow => {
    const user = requireUser(req);
    const u = db.get<UploadRow>('SELECT * FROM uploads WHERE id=?', (req.params as { id: string }).id);
    if (!u || u.user_id !== user.id) throw notFound('Upload not found.');
    return u;
  };

  app.get('/api/uploads/:id', async (req) => {
    const u = getUpload(req);
    return { uploadId: u.id, blobId: u.blob_id, received: u.received, size: u.size, chunkSize: CHUNK_SIZE };
  });

  app.put('/api/uploads/:id', async (req) => {
    const u = getUpload(req);
    const offset = Number((req.query as { offset?: string }).offset ?? 0);
    if (offset !== u.received) throw new HttpError(409, 'offset_mismatch', String(u.received));
    const remaining = u.size - u.received;
    const isFinal = Number(req.headers['content-length'] ?? 0) >= remaining;
    const blob = storage.get(u.blob_id)!;
    const size = await storage.append(blob, offset, req.body as AsyncIterable<Buffer>, Math.min(PART_MAX, remaining), isFinal);
    db.run('UPDATE uploads SET received=? WHERE id=?', size, u.id);
    return { received: size };
  });

  app.delete('/api/uploads/:id', async (req) => {
    const u = getUpload(req);
    await storage.remove(u.blob_id);
    db.run('DELETE FROM uploads WHERE id=?', u.id);
    return { ok: true };
  });

  app.post('/api/uploads/:id/complete', async (req): Promise<UploadResponse> => {
    const u = getUpload(req);
    if (u.received !== u.size) throw new HttpError(409, 'incomplete', `Received ${u.received} of ${u.size} bytes.`);
    const hints = (req.body ?? {}) as { audio?: AudioInfo; peaks?: number[] };
    const res = await finalize(storage.get(u.blob_id)!, u.kind, hints);
    db.run('DELETE FROM uploads WHERE id=?', u.id);
    return res;
  });

  /** One-shot upload for small files (artwork, avatars, short recordings). */
  app.post('/api/blobs', async (req): Promise<UploadResponse> => {
    const user = requireUser(req);
    const q = req.query as { filename?: string; kind?: string };
    const filename = str(q.filename, 'filename', { max: 255 });
    const kind = q.kind === 'audio' ? 'audio' : 'image';
    const mime = (req.headers['content-type'] && req.headers['content-type'] !== 'application/octet-stream') ? req.headers['content-type'] : mimeForFilename(filename);
    const id = uuid();
    const row = await storage.create({ id, ownerId: user.id, kind, filename, mime });
    try {
      await storage.append(row, 0, req.body as AsyncIterable<Buffer>, kind === 'image' ? IMAGE_MAX : ctx.cfg.maxUploadBytes, true);
    } catch (e) {
      await storage.remove(id);
      throw e;
    }
    return finalize(storage.get(id)!, kind, {});
  });

  async function finalize(row: BlobRow, kind: string, hints: { audio?: AudioInfo; peaks?: number[] }): Promise<UploadResponse> {
    const sha = await storage.hash(row);
    let audio: AudioInfo | null = null;
    let peaks: number[] | null = null;
    let artworkBlobId: string | null = null;
    if (kind === 'audio') {
      if (media.available) {
        const tmp = await storage.toTempFile(row, '.' + (extOf(row.filename) || 'bin'));
        try {
          audio = await media.probe(tmp);
          if (!audio) throw new HttpError(415, 'unsupported_audio', 'This file does not contain audio Scape can read.');
          peaks = (hints.peaks?.length ? hints.peaks : null) ?? (await media.peaks(tmp));
          artworkBlobId = await embeddedArtwork(ctx, row, tmp).catch(() => null);
          if (needsPlaybackRendition(audio.codec, audio.container)) {
            const out = join(ctx.cfg.tmpDir, `${row.id}-playback.flac`);
            try {
              await media.transcode(tmp, out, 'flac');
              await storage.putFile({ id: uuid(), ownerId: row.owner_id, kind: 'rendition', parentId: row.id, rendition: 'playback', filename: row.filename.replace(/\.[^.]+$/, '') + '.flac', mime: 'audio/flac' }, out);
            } finally {
              await rm(out, { force: true });
            }
          }
        } finally {
          await rm(tmp, { force: true });
        }
      } else {
        audio = sanitizeAudio(hints.audio);
        peaks = Array.isArray(hints.peaks) ? hints.peaks.slice(0, 20000).map(Number) : null;
      }
    }
    db.run("UPDATE blobs SET sha256=?, status='ready', audio=?, peaks=? WHERE id=?", sha, audio ? JSON.stringify(audio) : null, peaks ? JSON.stringify(peaks) : null, row.id);
    return { blobId: row.id, size: row.size, sha256: sha, mime: row.mime, audio, peaks, artworkBlobId };
  }

  app.post('/api/stream-url', async (req): Promise<StreamUrlResponse> => {
    const user = requireUser(req);
    const b = (req.body ?? {}) as { blobId?: string; quality?: string };
    const blobId = str(b.blobId, 'blobId');
    if (!ctx.access.canReadBlob(user.id, blobId)) throw forbidden();
    const row = storage.get(blobId);
    if (!row || row.status !== 'ready') throw notFound();
    return streamUrl(ctx, row, quality(b.quality), `u:${user.id}`);
  });

  app.get('/api/stream/:id', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const tok = readToken<{ b: string; d?: string }>((req.query as { t?: string }).t);
    if (!tok || tok.b !== id) throw forbidden('This link has expired.');
    const row = storage.get(id);
    if (!row) throw notFound();
    reply.header('access-control-allow-origin', '*');
    reply.header('cross-origin-resource-policy', 'cross-origin');
    return serve(req, reply, row, tok.d ? contentDisposition(tok.d) : undefined);
  });

  /** Authenticated read (offline downloads, artwork, avatars). */
  app.get('/api/blobs/:id', async (req, reply) => {
    const user = requireUser(req);
    const id = (req.params as { id: string }).id;
    if (!ctx.access.canReadBlob(user.id, id)) throw forbidden();
    const row = storage.get(id);
    if (!row || row.status !== 'ready') throw notFound();
    const q = (req.query as { r?: string }).r;
    const r = q ? await rendition(ctx, row, q) : row;
    reply.header('cache-control', 'private, max-age=31536000, immutable');
    reply.header('x-scape-rendition', r.id === row.id ? 'original' : r.rendition ?? 'original');
    return serve(req, reply, r);
  });

  app.post('/api/download-url', async (req) => {
    const user = requireUser(req);
    const b = (req.body ?? {}) as { versionId?: string; stemId?: string };
    let blobId: string | null = null;
    let name = 'audio';
    if (b.stemId) {
      const s = db.getRecord('stems', b.stemId);
      if (!s || !ctx.access.versionRole(user.id, s.versionId)) throw notFound();
      const v = db.getRecord('versions', s.versionId)!;
      const t = db.getRecord('tracks', v.trackId)!;
      blobId = s.blobId;
      name = `${t.title} (${v.label}) - ${s.name}.flac`;
    } else {
      const v = b.versionId ? db.getRecord('versions', b.versionId) : undefined;
      if (!v || !v.blobId) throw notFound();
      const role = ctx.access.versionRole(user.id, v.id);
      if (!role || role === 'viewer') throw forbidden('You do not have permission to download this.');
      const t = db.getRecord('tracks', v.trackId)!;
      blobId = v.blobId;
      name = `${t.title} (${v.label}).${extOf(v.filename) || 'audio'}`;
    }
    const row = storage.get(blobId);
    if (!row) throw notFound();
    const t = signToken({ b: row.id, exp: Date.now() + 15 * 60_000, d: name });
    return { url: `/api/stream/${row.id}?t=${t}`, filename: name };
  });
}

/** Normalises a requested stream quality. */
export function quality(q: unknown): 'lossless' | 'high' | 'aac' | 'original' {
  return q === 'high' || q === 'aac' || q === 'original' ? q : 'lossless';
}

/** Choose which stored file to serve for a requested quality. */
export async function rendition(ctx: Ctx, row: BlobRow, quality: string): Promise<BlobRow> {
const { db, storage, media } = ctx;
  if (quality === 'original') return row;
  // AAC in an MPEG-4 container: what Apple's media stack decodes natively, for the iOS app.
  if (quality === 'aac' && media.available) {
    const existing = db.get<BlobRow>("SELECT * FROM blobs WHERE parent_id=? AND rendition='aac' AND status='ready'", row.id);
    if (existing) return existing;
    const src = db.get<BlobRow>("SELECT * FROM blobs WHERE parent_id=? AND rendition='playback' AND status='ready'", row.id) ?? row;
    const tmp = await storage.toTempFile(src, '.' + (extOf(src.filename) || 'bin'));
    const out = join(ctx.cfg.tmpDir, `${row.id}-aac.m4a`);
    try {
      await media.transcode(tmp, out, 'aac');
      return await storage.putFile({ id: uuid(), ownerId: row.owner_id, kind: 'rendition', parentId: row.id, rendition: 'aac', filename: row.filename.replace(/\.[^.]+$/, '') + '.m4a', mime: 'audio/mp4' }, out);
    } catch {
      return src;
    } finally {
      await rm(tmp, { force: true });
      await rm(out, { force: true });
    }
  }
  if (quality === 'high' && media.available) {
    const existing = db.get<BlobRow>("SELECT * FROM blobs WHERE parent_id=? AND rendition='high' AND status='ready'", row.id);
    if (existing) return existing;
    const src = db.get<BlobRow>("SELECT * FROM blobs WHERE parent_id=? AND rendition='playback' AND status='ready'", row.id) ?? row;
    const tmp = await storage.toTempFile(src, '.' + (extOf(src.filename) || 'bin'));
    const out = join(ctx.cfg.tmpDir, `${row.id}-high.webm`);
    try {
      await media.transcode(tmp, out, 'opus');
      return await storage.putFile({ id: uuid(), ownerId: row.owner_id, kind: 'rendition', parentId: row.id, rendition: 'high', filename: row.filename.replace(/\.[^.]+$/, '') + '.webm', mime: 'audio/webm' }, out);
    } catch {
      return src;
    } finally {
      await rm(tmp, { force: true });
      await rm(out, { force: true });
    }
  }
  return db.get<BlobRow>("SELECT * FROM blobs WHERE parent_id=? AND rendition='playback' AND status='ready'", row.id) ?? row;
}

/** Issue a signed, expiring URL usable directly by <audio> / native players. */
export async function streamUrl(ctx: Ctx, row: BlobRow, quality: string, scope: string): Promise<StreamUrlResponse> {
const r = await rendition(ctx, row, quality);
  const expiresAt = Date.now() + 6 * 3600_000;
  const t = signToken({ b: r.id, exp: expiresAt, s: scope });
  return { url: `/api/stream/${r.id}?t=${t}`, expiresAt, rendition: r.id === row.id ? 'original' : (r.rendition as 'playback' | 'high' | 'aac') };
}


export async function serve(req: FastifyRequest, reply: FastifyReply, row: BlobRow, disposition?: string) {
  const ctx = (req.server as unknown as { scape: Ctx }).scape;
  const size = row.size;
  reply.header('accept-ranges', 'bytes');
  reply.header('content-type', row.mime || 'application/octet-stream');
  reply.header('x-content-type-options', 'nosniff');
  if (disposition) reply.header('content-disposition', disposition);
  const range = req.headers.range;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!m) return reply.code(416).header('content-range', `bytes */${size}`).send();
    let start = m[1] === '' ? size - Number(m[2]) : Number(m[1]);
    let end = m[1] === '' ? size - 1 : m[2] === '' ? size - 1 : Number(m[2]);
    if (start < 0) start = 0;
    if (end >= size) end = size - 1;
    if (start > end || start >= size) return reply.code(416).header('content-range', `bytes */${size}`).send();
    reply.code(206).header('content-range', `bytes ${start}-${end}/${size}`).header('content-length', end - start + 1);
    if (req.method === 'HEAD') return reply.send();
    return reply.send(ctx.storage.stream(row, start, end));
  }
  reply.header('content-length', size);
  if (req.method === 'HEAD') return reply.send();
  return reply.send(ctx.storage.stream(row));
}

function sanitizeAudio(a: AudioInfo | undefined): AudioInfo | null {
  if (!a || typeof a !== 'object') return null;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  return {
    codec: typeof a.codec === 'string' ? a.codec.slice(0, 40) : null,
    container: typeof a.container === 'string' ? a.container.slice(0, 40) : null,
    sampleRate: n(a.sampleRate), channels: n(a.channels), bitDepth: n(a.bitDepth), bitrate: n(a.bitrate),
    duration: n(a.duration) ?? 0, lossless: !!a.lossless,
  };
}
