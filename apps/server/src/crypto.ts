import {
  createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb) as (pw: string | Buffer, salt: Buffer, keylen: number, opts: object) => Promise<Buffer>;

// ---------------------------------------------------------------------------
// Passwords: scrypt (memory-hard, built into Node — no native dependencies).
// ---------------------------------------------------------------------------
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 96 * 1024 * 1024 };

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password.normalize('NFKC'), salt, 64, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  if (!stored) {
    // Burn comparable time so missing users are not distinguishable by timing.
    await scrypt(password, randomBytes(16), 64, SCRYPT);
    return false;
  }
  const [alg, n, r, p, saltB64, keyB64] = stored.split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(keyB64, 'base64');
  const key = await scrypt(password.normalize('NFKC'), Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(n), r: Number(r), p: Number(p), maxmem: SCRYPT.maxmem,
  });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

// ---------------------------------------------------------------------------
// Signed values (stream URLs, share sessions). HMAC-SHA256 with a key derived
// from the master key so it can be rotated independently of data keys.
// ---------------------------------------------------------------------------
let signingKey: Buffer | null = null;
export function initSigning(master: Buffer) {
  signingKey = createHmac('sha256', master).update('scape:signing:v1').digest();
}

export function sign(value: string): string {
  if (!signingKey) throw new Error('signing not initialised');
  return createHmac('sha256', signingKey).update(value).digest('base64url');
}

export function verifySig(value: string, sig: string | undefined | null): boolean {
  if (!sig) return false;
  const a = Buffer.from(sign(value));
  const b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Compact signed token: base64url(json).sig */
export function signToken(payload: Record<string, unknown>): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function readToken<T = Record<string, unknown>>(token: string | undefined | null): (T & { exp?: number }) | null {
  if (!token) return null;
  const [body, sig] = token.split('.');
  if (!body || !verifySig(body, sig)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (typeof data.exp === 'number' && data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Envelope encryption. Every blob gets a random 256-bit data key, wrapped with
// the master key (AES-256-GCM). Content is encrypted in fixed-size chunks so
// any byte range can be decrypted independently (seekable streaming).
// ---------------------------------------------------------------------------
export const CHUNK_SIZE = 256 * 1024; // plaintext bytes per chunk
export const TAG_SIZE = 16;
export const ENC_CHUNK_SIZE = CHUNK_SIZE + TAG_SIZE;

export interface BlobKey {
  key: Buffer;
  noncePrefix: Buffer; // 8 bytes
}

export function newBlobKey(): BlobKey {
  return { key: randomBytes(32), noncePrefix: randomBytes(8) };
}

export function wrapKey(master: Buffer, bk: BlobKey): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', master, iv);
  const ct = Buffer.concat([c.update(Buffer.concat([bk.key, bk.noncePrefix])), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
}

export function unwrapKey(master: Buffer, wrapped: string): BlobKey {
  const raw = Buffer.from(wrapped, 'base64');
  const d = createDecipheriv('aes-256-gcm', master, raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  const pt = Buffer.concat([d.update(raw.subarray(28)), d.final()]);
  return { key: pt.subarray(0, 32), noncePrefix: pt.subarray(32, 40) };
}

function nonce(bk: BlobKey, index: number): Buffer {
  const n = Buffer.alloc(12);
  bk.noncePrefix.copy(n, 0);
  n.writeUInt32BE(index >>> 0, 8);
  return n;
}

function aad(blobId: string, index: number): Buffer {
  return Buffer.from(`${blobId}:${index}`);
}

export function encryptChunk(bk: BlobKey, blobId: string, index: number, plain: Buffer): Buffer {
  const c = createCipheriv('aes-256-gcm', bk.key, nonce(bk, index));
  c.setAAD(aad(blobId, index));
  return Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]);
}

export function decryptChunk(bk: BlobKey, blobId: string, index: number, enc: Buffer): Buffer {
  const d = createDecipheriv('aes-256-gcm', bk.key, nonce(bk, index));
  d.setAAD(aad(blobId, index));
  d.setAuthTag(enc.subarray(enc.length - TAG_SIZE));
  return Buffer.concat([d.update(enc.subarray(0, enc.length - TAG_SIZE)), d.final()]);
}

export function encryptedSize(plainSize: number): number {
  const chunks = Math.max(1, Math.ceil(plainSize / CHUNK_SIZE));
  return plainSize + chunks * TAG_SIZE;
}
