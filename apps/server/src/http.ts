import type { FastifyReply, FastifyRequest } from 'fastify';
import type { User } from '@aidenlive/scape-core';
import { sha256 } from './crypto.ts';
import type { Ctx } from './context.ts';

export class HttpError extends Error {
  constructor(public statusCode: number, public code: string, message?: string) {
    super(message ?? code);
  }
}

export const bad = (msg: string) => new HttpError(400, 'bad_request', msg);
export const forbidden = (msg = 'You do not have access to this.') => new HttpError(403, 'forbidden', msg);
export const notFound = (msg = 'Not found.') => new HttpError(404, 'not_found', msg);

export interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  avatar_blob_id: string | null;
  is_admin: number;
  settings: string;
  created_at: number;
  updated_at: number;
}

export function toUser(r: UserRow): User {
  return { id: r.id, email: r.email, name: r.name, avatarBlobId: r.avatar_blob_id, isAdmin: !!r.is_admin, createdAt: r.created_at };
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: User;
    sessionId?: string;
  }
}

export function bearer(req: FastifyRequest): string | null {
  const h = req.headers.authorization;
  if (h && h.startsWith('Bearer ')) return h.slice(7).trim();
  return null;
}

/** Resolve the session (if any) and attach `req.user`. */
export function authenticate(ctx: Ctx, req: FastifyRequest) {
  const token = bearer(req);
  if (!token) return;
  const s = ctx.db.get<{ id: string; user_id: string; expires_at: number; last_seen_at: number }>(
    'SELECT id, user_id, expires_at, last_seen_at FROM sessions WHERE token_hash=?', sha256(token),
  );
  if (!s || s.expires_at < Date.now()) return;
  const u = ctx.db.get<UserRow>('SELECT * FROM users WHERE id=?', s.user_id);
  if (!u) return;
  req.user = toUser(u);
  req.sessionId = s.id;
  if (Date.now() - s.last_seen_at > 60_000) ctx.db.run('UPDATE sessions SET last_seen_at=? WHERE id=?', Date.now(), s.id);
}

export function requireUser(req: FastifyRequest): User {
  if (!req.user) throw new HttpError(401, 'unauthorized', 'Sign in to continue.');
  return req.user;
}

/** Minimal fixed-window rate limiter keyed by IP + bucket. */
const windows = new Map<string, { n: number; reset: number }>();
export function rateLimit(req: FastifyRequest, bucket: string, max: number, windowMs: number) {
  const key = `${bucket}:${req.ip}`;
  const now = Date.now();
  const w = windows.get(key);
  if (!w || w.reset < now) {
    windows.set(key, { n: 1, reset: now + windowMs });
  } else if (++w.n > max) {
    throw new HttpError(429, 'rate_limited', 'Too many attempts. Try again in a moment.');
  }
  if (windows.size > 50_000) for (const [k, v] of windows) if (v.reset < now) windows.delete(k);
}

export function str(v: unknown, field: string, opts: { max?: number; min?: number; optional?: boolean } = {}): string {
  if (v === undefined || v === null) {
    if (opts.optional) return '';
    throw bad(`${field} is required`);
  }
  if (typeof v !== 'string') throw bad(`${field} must be a string`);
  const s = v.trim();
  if (opts.min && s.length < opts.min) throw bad(`${field} must be at least ${opts.min} characters`);
  if (opts.max && s.length > opts.max) throw bad(`${field} must be at most ${opts.max} characters`);
  return s;
}

export function clientName(req: FastifyRequest): string {
  const c = req.headers['x-scape-client'];
  return (Array.isArray(c) ? c[0] : c)?.slice(0, 80) ?? String(req.headers['user-agent'] ?? '').slice(0, 80);
}

export function contentDisposition(filename: string, inline = false): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export function sendError(reply: FastifyReply, e: unknown) {
  if (e instanceof HttpError) return reply.code(e.statusCode).send({ error: e.code, message: e.message });
  throw e;
}
