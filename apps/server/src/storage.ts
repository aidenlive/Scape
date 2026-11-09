import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open, rm, stat, type FileHandle } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createHash } from 'node:crypto';
import type { Config } from './config.ts';
import type { DB } from './db.ts';
import {
  CHUNK_SIZE, ENC_CHUNK_SIZE, TAG_SIZE, decryptChunk, encryptChunk, newBlobKey, unwrapKey, wrapKey, type BlobKey,
} from './crypto.ts';

export interface BlobRow {
  id: string;
  owner_id: string;
  kind: string;
  parent_id: string | null;
  rendition: string | null;
  filename: string;
  mime: string;
  size: number;
  sha256: string | null;
  path: string;
  wrapped_key: string;
  audio: string | null;
  peaks: string | null;
  status: string;
  artwork_blob_id?: string | null;
  art_checked?: number;
  created_at: number;
}

/**
 * Encrypted, chunked blob store on the local filesystem.
 *
 * Layout: <blobDir>/<id[0:2]>/<id[2:4]>/<id>.scp — a flat sequence of
 * AES-256-GCM chunks (CHUNK_SIZE plaintext + 16-byte tag). The data key and
 * nonce prefix live (wrapped by the master key) in the `blobs` table.
 */
export class Storage {
  constructor(private cfg: Config, private db: DB) {}

  pathFor(id: string): string {
    return join(this.cfg.blobDir, id.slice(0, 2), id.slice(2, 4), `${id}.scp`);
  }

  key(row: Pick<BlobRow, 'wrapped_key'>): BlobKey {
    return unwrapKey(this.cfg.masterKey, row.wrapped_key);
  }

  get(id: string): BlobRow | undefined {
    return this.db.get<BlobRow>('SELECT * FROM blobs WHERE id=?', id);
  }

  /** Reserve a blob row and empty file; content is appended with `append`. */
  async create(opts: { id: string; ownerId: string; kind: string; filename: string; mime: string; parentId?: string | null; rendition?: string | null; status?: string }): Promise<BlobRow> {
    const bk = newBlobKey();
    const path = this.pathFor(opts.id);
    await mkdir(dirname(path), { recursive: true });
    const fh = await open(path, 'w', 0o600);
    await fh.close();
    this.db.run(
      `INSERT INTO blobs (id, owner_id, kind, parent_id, rendition, filename, mime, size, path, wrapped_key, status, created_at)
       VALUES (?,?,?,?,?,?,?,0,?,?,?,?)`,
      opts.id, opts.ownerId, opts.kind, opts.parentId ?? null, opts.rendition ?? null, opts.filename, opts.mime, path,
      wrapKey(this.cfg.masterKey, bk), opts.status ?? 'uploading', Date.now(),
    );
    return this.get(opts.id)!;
  }

  /**
   * Append plaintext at `offset` (must equal the current size and be chunk
   * aligned). Returns the new size. Callers stream parts of any length; the
   * writer encrypts whole chunks and only allows a partial chunk at the end.
   */
  async append(row: BlobRow, offset: number, source: AsyncIterable<Buffer | Uint8Array>, limit: number, isFinal: boolean): Promise<number> {
    if (offset % CHUNK_SIZE !== 0) throw Object.assign(new Error('offset must be chunk aligned'), { statusCode: 400 });
    const bk = this.key(row);
    const fh = await open(row.path, 'r+');
    let index = offset / CHUNK_SIZE;
    let pos = index * ENC_CHUNK_SIZE;
    let pending: Buffer[] = [];
    let pendingLen = 0;
    let written = 0;
    const flush = async (buf: Buffer) => {
      const enc = encryptChunk(bk, row.id, index, buf);
      await fh.write(enc, 0, enc.length, pos);
      pos += enc.length;
      index++;
      written += buf.length;
    };
    try {
      for await (const part of source) {
        let b = Buffer.isBuffer(part) ? part : Buffer.from(part);
        if (written + pendingLen + b.length > limit) throw Object.assign(new Error('part too large'), { statusCode: 413 });
        pending.push(b);
        pendingLen += b.length;
        while (pendingLen >= CHUNK_SIZE) {
          const all = Buffer.concat(pending);
          await flush(all.subarray(0, CHUNK_SIZE));
          b = all.subarray(CHUNK_SIZE);
          pending = b.length ? [b] : [];
          pendingLen = b.length;
        }
      }
      if (pendingLen > 0) {
        if (!isFinal) throw Object.assign(new Error(`non-final parts must be a multiple of ${CHUNK_SIZE} bytes`), { statusCode: 400 });
        await flush(Buffer.concat(pending));
      }
      await fh.truncate(pos);
    } finally {
      await fh.close();
    }
    const size = offset + written;
    this.db.run('UPDATE blobs SET size=? WHERE id=?', size, row.id);
    return size;
  }

  /** Store a whole file/stream as a new blob (used for renditions, stems, recordings). */
  async putStream(opts: { id: string; ownerId: string; kind: string; filename: string; mime: string; parentId?: string | null; rendition?: string | null }, source: AsyncIterable<Buffer | Uint8Array>): Promise<BlobRow> {
    const row = await this.create({ ...opts, status: 'processing' });
    await this.append(row, 0, source, Number.MAX_SAFE_INTEGER, true);
    const sha = await this.hash(this.get(row.id)!);
    this.db.run("UPDATE blobs SET sha256=?, status='ready' WHERE id=?", sha, row.id);
    return this.get(row.id)!;
  }

  async putFile(opts: Parameters<Storage['putStream']>[0], filePath: string): Promise<BlobRow> {
    return this.putStream(opts, createReadStream(filePath, { highWaterMark: CHUNK_SIZE }));
  }

  /** Decrypt bytes [start, end] (inclusive) as an async iterable of Buffers. */
  async *read(row: BlobRow, start = 0, end = row.size - 1): AsyncGenerator<Buffer> {
    if (row.size === 0 || end < start) return;
    const bk = this.key(row);
    const fh: FileHandle = await open(row.path, 'r');
    try {
      const first = Math.floor(start / CHUNK_SIZE);
      const last = Math.floor(end / CHUNK_SIZE);
      const totalChunks = Math.ceil(row.size / CHUNK_SIZE);
      for (let i = first; i <= last && i < totalChunks; i++) {
        const plainLen = i === totalChunks - 1 ? row.size - i * CHUNK_SIZE : CHUNK_SIZE;
        const encLen = plainLen + TAG_SIZE;
        const buf = Buffer.alloc(encLen);
        const { bytesRead } = await fh.read(buf, 0, encLen, i * ENC_CHUNK_SIZE);
        if (bytesRead !== encLen) throw new Error(`blob ${row.id} truncated at chunk ${i}`);
        let plain = decryptChunk(bk, row.id, i, buf);
        const chunkStart = i * CHUNK_SIZE;
        const s = Math.max(0, start - chunkStart);
        const e = Math.min(plain.length, end - chunkStart + 1);
        if (s > 0 || e < plain.length) plain = plain.subarray(s, e);
        yield plain;
      }
    } finally {
      await fh.close();
    }
  }

  stream(row: BlobRow, start?: number, end?: number): Readable {
    return Readable.from(this.read(row, start, end));
  }

  async readAll(row: BlobRow): Promise<Buffer> {
    const parts: Buffer[] = [];
    for await (const p of this.read(row)) parts.push(p);
    return Buffer.concat(parts);
  }

  async hash(row: BlobRow): Promise<string> {
    const h = createHash('sha256');
    for await (const p of this.read(row)) h.update(p);
    return h.digest('hex');
  }

  /** Decrypt to a temporary plaintext file (for ffmpeg / demucs). Caller must delete. */
  async toTempFile(row: BlobRow, ext: string): Promise<string> {
    const p = join(this.cfg.tmpDir, `${row.id}-${Date.now()}${ext}`);
    await pipeline(this.stream(row), createWriteStream(p, { mode: 0o600 }));
    return p;
  }

  async remove(id: string) {
    const row = this.get(id);
    if (!row) return;
    for (const child of this.db.all<{ id: string }>('SELECT id FROM blobs WHERE parent_id=?', id)) await this.remove(child.id);
    await rm(row.path, { force: true });
    this.db.run('DELETE FROM blobs WHERE id=?', id);
    this.db.run('DELETE FROM blob_refs WHERE blob_id=?', id);
  }

  async diskUsage(ownerId: string): Promise<number> {
    const r = this.db.get<{ s: number }>("SELECT COALESCE(SUM(size),0) AS s FROM blobs WHERE owner_id=? AND status='ready'", ownerId);
    return r?.s ?? 0;
  }

  async exists(row: BlobRow): Promise<boolean> {
    try { await stat(row.path); return true; } catch { return false; }
  }
}
