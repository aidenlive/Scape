// HTTP client, configuration and library helpers shared by the CLI and the MCP server.
import { mkdirSync, readFileSync, writeFileSync, chmodSync, existsSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

export const VERSION = '1.0.0';
export const CLIENT = 'scape-cli/1.0';

export class CliError extends Error {
  /** @param {string} message @param {number} [code] */
  constructor(message, code = 1) {
    super(message);
    this.code = code;
  }
}

// ------------------------------------------------------------- config

export function configPath() {
  if (process.env.SCAPE_CONFIG) return process.env.SCAPE_CONFIG;
  const base = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  return join(base, 'scape', 'config.json');
}

/** @returns {{ server?: string, token?: string, email?: string }} */
export function readConfig() {
  const p = configPath();
  let cfg = {};
  if (existsSync(p)) {
    try { cfg = JSON.parse(readFileSync(p, 'utf8')); } catch { throw new CliError(`Config file ${p} is not valid JSON.`); }
  }
  if (process.env.SCAPE_SERVER) cfg.server = process.env.SCAPE_SERVER;
  if (process.env.SCAPE_TOKEN) cfg.token = process.env.SCAPE_TOKEN;
  if (cfg.server) cfg.server = cfg.server.replace(/\/+$/, '');
  return cfg;
}

/** @param {{ server?: string, token?: string, email?: string }} cfg */
export function writeConfig(cfg) {
  const p = configPath();
  mkdirSync(dirname(p), { recursive: true, mode: 0o700 });
  writeFileSync(p, JSON.stringify(cfg, null, 2) + '\n', { mode: 0o600 });
  try { chmodSync(p, 0o600); } catch { /* non-POSIX */ }
}

export function clearConfig() {
  rmSync(configPath(), { force: true });
}

// ------------------------------------------------------------- http

export class Client {
  /** @param {{ server?: string, token?: string }} cfg */
  constructor(cfg) {
    if (!cfg.server) throw new CliError('No server configured. Run `scape login <server> <email>` or set SCAPE_SERVER.');
    this.server = cfg.server.replace(/\/+$/, '');
    this.token = cfg.token ?? null;
  }

  requireAuth() {
    if (!this.token) throw new CliError('Not signed in. Run `scape login <server> <email>` or set SCAPE_TOKEN.');
  }

  /**
   * @param {string} method
   * @param {string} path
   * @param {{ body?: unknown, raw?: boolean, auth?: boolean, headers?: Record<string,string> }} [opts]
   */
  async request(method, path, opts = {}) {
    const headers = { 'x-scape-client': CLIENT, ...(opts.headers ?? {}) };
    if (opts.auth !== false) {
      this.requireAuth();
      headers.authorization = `Bearer ${this.token}`;
    }
    let body;
    if (opts.body instanceof Uint8Array) {
      body = opts.body;
      headers['content-type'] = 'application/octet-stream';
    } else if (opts.body !== undefined) {
      body = JSON.stringify(opts.body);
      headers['content-type'] = 'application/json';
    }
    let res;
    try {
      res = await fetch(this.server + path, { method, headers, body });
    } catch (e) {
      throw new CliError(`Cannot reach ${this.server}: ${/** @type {Error} */ (e).cause?.message ?? /** @type {Error} */ (e).message}`);
    }
    if (!res.ok) {
      let msg = `${res.status} ${res.statusText}`;
      try { const j = await res.json(); if (j?.message) msg = j.message; } catch { /* not json */ }
      throw new CliError(msg);
    }
    if (opts.raw) return res;
    const ct = res.headers.get('content-type') ?? '';
    return ct.includes('json') ? res.json() : res.text();
  }

  get(path, opts) { return this.request('GET', path, opts); }
  post(path, body, opts) { return this.request('POST', path, { ...opts, body: body ?? {} }); }
  put(path, body, opts) { return this.request('PUT', path, { ...opts, body }); }

  /** Full library snapshot (live records only). */
  async library() {
    /** @type {Record<string, any[]>} */
    const tables = {};
    const users = [];
    let since = 0;
    for (let page = 0; page < 10000; page++) {
      const r = await this.get(`/api/sync/pull?since=${since}`);
      for (const [t, recs] of Object.entries(r.changes)) {
        const map = (tables[t] ??= []);
        for (const rec of recs) map.push(rec);
      }
      users.push(...r.users);
      since = r.rev;
      if (!r.more) break;
    }
    /** @type {Record<string, Map<string, any>>} */
    const lib = {};
    for (const [t, recs] of Object.entries(tables)) {
      const m = new Map();
      for (const rec of recs) {
        if (rec.purged || rec.deletedAt) m.delete(rec.id);
        else m.set(rec.id, rec);
      }
      lib[t] = m;
    }
    const all = (t) => [...(lib[t]?.values() ?? [])];
    return { all, get: (t, id) => lib[t]?.get(id), users: new Map(users.map((u) => [u.id, u])) };
  }

  /** @param {{ table: string, record: Record<string, unknown> }[]} ops */
  async push(ops) {
    // Monotonic op clock: the server rejects changes older than the record.
    const at = Math.max(Date.now(), (this.lastAt ?? 0) + 1);
    this.lastAt = at + ops.length;
    const payload = ops.map((o, i) => ({ opId: randomUUID(), table: o.table, record: o.record, at: at + i }));
    const r = await this.post('/api/sync/push', { ops: payload });
    if (r.rejected?.length) throw new CliError(r.rejected.map((x) => x.reason.replace(/^[a-z_]+: /, '')).join('; '));
    return r;
  }
}

// ------------------------------------------------------------- library helpers (mirror packages/core/src/library.ts)

/** @param {string} filename */
export function titleFromFilename(filename) {
  let t = filename.replace(/\.[a-z0-9]+$/i, '');
  t = t.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/\s*[-(\[]?\s*(v|ver|version)\s*\d+[)\]]?\s*$/i, '').trim();
  return t || 'Untitled';
}

/** @param {string} filename */
export function songKey(filename) {
  return titleFromFilename(filename)
    .toLowerCase()
    .replace(/\b(final|master|mix|demo|rough|bounce|edit|alt|instrumental|inst)\b.*$/, '')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

/** @param {{ label: string }[]} existing */
export function nextVersionLabel(existing) {
  let max = 0;
  for (const v of existing) {
    const m = /^v(\d+)/i.exec(v.label);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `v${Math.max(max, existing.length) + 1}`;
}

const PROJECT_COLORS = ['#3B2F2A', '#24323A', '#2E3A2A', '#3A2A36', '#38331F', '#1F2C36', '#40302A', '#2A2A3A'];
/** @param {string} seed */
export function pickColor(seed) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return PROJECT_COLORS[Math.abs(h) % PROJECT_COLORS.length];
}

/** @param {number} seconds */
export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const t = Math.floor(seconds);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/** @param {string} text */
export function parseTime(text) {
  const parts = String(text).trim().split(':');
  if (!parts.length || parts.length > 3 || parts.some((p) => p === '' || isNaN(Number(p)))) return null;
  return parts.reduce((acc, p) => acc * 60 + Number(p), 0);
}

/** @param {string} value e.g. "7d", "12h", "2026-12-01" → epoch ms */
export function parseExpiry(value) {
  const m = /^(\d+)\s*([dhw])$/i.exec(value);
  if (m) {
    const n = Number(m[1]);
    const unit = { d: 86400_000, h: 3600_000, w: 7 * 86400_000 }[m[2].toLowerCase()];
    return Date.now() + n * unit;
  }
  const d = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T23:59:59` : value);
  if (Number.isNaN(d)) throw new CliError(`Cannot read expiry "${value}". Use 7d, 12h, 2w or YYYY-MM-DD.`, 2);
  return d;
}

const MIME = { wav: 'audio/wav', flac: 'audio/flac', aif: 'audio/aiff', aiff: 'audio/aiff', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm' };
/** @param {string} filename */
export function mimeFor(filename) {
  const ext = /\.([a-z0-9]+)$/i.exec(filename)?.[1]?.toLowerCase() ?? '';
  return MIME[ext] ?? 'application/octet-stream';
}

export { randomUUID as uuid };
