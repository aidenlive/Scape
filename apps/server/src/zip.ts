import { crc32 } from 'node:zlib';
import type { Writable } from 'node:stream';

/**
 * Streaming ZIP writer (STORE method — audio is already compressed or should
 * stay bit-exact). Supports Zip64 for archives and entries beyond 4 GiB, and
 * UTF-8 file names. Writes directly to a Node writable with backpressure.
 */
const MAX32 = 0xffffffff;

interface Entry { name: Buffer; crc: number; size: number; offset: number; zip64: boolean; time: number; date: number }

function dosDateTime(d: Date) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

export class ZipWriter {
  private offset = 0;
  private entries: Entry[] = [];
  constructor(private out: Writable) {}

  private async write(buf: Buffer) {
    this.offset += buf.length;
    if (!this.out.write(buf)) await new Promise<void>((r, j) => { this.out.once('drain', r); this.out.once('error', j); });
  }

  async add(name: string, size: number, data: AsyncIterable<Buffer | Uint8Array> | Buffer, mtime = new Date()) {
    const nameBuf = Buffer.from(name.replace(/\\/g, '/'), 'utf8');
    const zip64 = size >= MAX32 || this.offset >= MAX32;
    const { time, date } = dosDateTime(mtime);
    const entry: Entry = { name: nameBuf, crc: 0, size: 0, offset: this.offset, zip64, time, date };
    const extra = zip64 ? Buffer.alloc(20) : Buffer.alloc(0);
    if (zip64) { extra.writeUInt16LE(0x0001, 0); extra.writeUInt16LE(16, 2); }
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(zip64 ? 45 : 20, 4);
    h.writeUInt16LE(0x0808, 6); // data descriptor + UTF-8
    h.writeUInt16LE(0, 8); // store
    h.writeUInt16LE(time, 10);
    h.writeUInt16LE(date, 12);
    h.writeUInt32LE(0, 14);
    h.writeUInt32LE(zip64 ? MAX32 : 0, 18);
    h.writeUInt32LE(zip64 ? MAX32 : 0, 22);
    h.writeUInt16LE(nameBuf.length, 26);
    h.writeUInt16LE(extra.length, 28);
    await this.write(Buffer.concat([h, nameBuf, extra]));
    let crc = 0;
    let written = 0;
    const chunks = Buffer.isBuffer(data) ? [data] : data;
    for await (const c of chunks) {
      const b = Buffer.isBuffer(c) ? c : Buffer.from(c);
      crc = crc32(b, crc);
      written += b.length;
      await this.write(b);
    }
    entry.crc = crc >>> 0;
    entry.size = written;
    const dd = Buffer.alloc(zip64 ? 24 : 16);
    dd.writeUInt32LE(0x08074b50, 0);
    dd.writeUInt32LE(entry.crc, 4);
    if (zip64) { dd.writeBigUInt64LE(BigInt(written), 8); dd.writeBigUInt64LE(BigInt(written), 16); }
    else { dd.writeUInt32LE(written, 8); dd.writeUInt32LE(written, 12); }
    await this.write(dd);
    this.entries.push(entry);
  }

  async finish() {
    const cdStart = this.offset;
    for (const e of this.entries) {
      const needs64 = e.zip64 || e.size >= MAX32 || e.offset >= MAX32;
      const extra = needs64 ? Buffer.alloc(28) : Buffer.alloc(0);
      if (needs64) {
        extra.writeUInt16LE(0x0001, 0); extra.writeUInt16LE(24, 2);
        extra.writeBigUInt64LE(BigInt(e.size), 4); extra.writeBigUInt64LE(BigInt(e.size), 12); extra.writeBigUInt64LE(BigInt(e.offset), 20);
      }
      const c = Buffer.alloc(46);
      c.writeUInt32LE(0x02014b50, 0);
      c.writeUInt16LE((3 << 8) | (needs64 ? 45 : 20), 4); // made by unix
      c.writeUInt16LE(needs64 ? 45 : 20, 6);
      c.writeUInt16LE(0x0808, 8);
      c.writeUInt16LE(0, 10);
      c.writeUInt16LE(e.time, 12);
      c.writeUInt16LE(e.date, 14);
      c.writeUInt32LE(e.crc, 16);
      c.writeUInt32LE(needs64 ? MAX32 : e.size, 20);
      c.writeUInt32LE(needs64 ? MAX32 : e.size, 24);
      c.writeUInt16LE(e.name.length, 28);
      c.writeUInt16LE(extra.length, 30);
      c.writeUInt16LE(0, 32); c.writeUInt16LE(0, 34); c.writeUInt16LE(0, 36);
      c.writeUInt32LE((0o100644 << 16) >>> 0, 38);
      c.writeUInt32LE(needs64 ? MAX32 : e.offset, 42);
      await this.write(Buffer.concat([c, e.name, extra]));
    }
    const cdSize = this.offset - cdStart;
    const n = this.entries.length;
    const need64 = n >= 0xffff || cdStart >= MAX32 || cdSize >= MAX32 || this.entries.some((e) => e.zip64);
    if (need64) {
      const z64Offset = this.offset;
      const r = Buffer.alloc(56);
      r.writeUInt32LE(0x06064b50, 0); r.writeBigUInt64LE(44n, 4); r.writeUInt16LE(45, 12); r.writeUInt16LE(45, 14);
      r.writeUInt32LE(0, 16); r.writeUInt32LE(0, 20); r.writeBigUInt64LE(BigInt(n), 24); r.writeBigUInt64LE(BigInt(n), 32);
      r.writeBigUInt64LE(BigInt(cdSize), 40); r.writeBigUInt64LE(BigInt(cdStart), 48);
      const loc = Buffer.alloc(20);
      loc.writeUInt32LE(0x07064b50, 0); loc.writeUInt32LE(0, 4); loc.writeBigUInt64LE(BigInt(z64Offset), 8); loc.writeUInt32LE(1, 16);
      await this.write(Buffer.concat([r, loc]));
    }
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4); eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(Math.min(n, 0xffff), 8); eocd.writeUInt16LE(Math.min(n, 0xffff), 10);
    eocd.writeUInt32LE(need64 ? MAX32 : cdSize, 12);
    eocd.writeUInt32LE(need64 ? MAX32 : cdStart, 16);
    eocd.writeUInt16LE(0, 20);
    await this.write(eocd);
  }
}

/** Make a string safe as a path segment on every major filesystem. */
export function safeName(s: string, fallback = 'Untitled'): string {
  const out = s.replace(/[\u0000-\u001f<>:"/\\|?*]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
  return (out || fallback).slice(0, 120);
}
