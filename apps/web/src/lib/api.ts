import { CLIENT_HEADER, type ApiError, type AudioInfo, type UploadResponse } from '@aidenlive/scape-core';
import { platform } from './platform';

/**
 * HTTP client. On the web the server is same-origin; native shells store a
 * server URL chosen at sign-in. The bearer token lives in app storage.
 */
const SERVER_KEY = 'scape.server';
const TOKEN_KEY = 'scape.token';

export function serverUrl(): string {
  try { return localStorage.getItem(SERVER_KEY) ?? defaultServer(); } catch { return defaultServer(); }
}

function defaultServer(): string {
  return platform.isNative ? '' : '';
}

export function setServerUrl(url: string) {
  const clean = url.trim().replace(/\/+$/, '');
  try {
    if (clean) localStorage.setItem(SERVER_KEY, clean);
    else localStorage.removeItem(SERVER_KEY);
  } catch { /* storage unavailable */ }
}

export function getToken(): string | null {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}

export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* storage unavailable */ }
}

export function absolute(path: string): string {
  if (/^https?:\/\//.test(path)) return path;
  return serverUrl() + path;
}

export class ApiRequestError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
  get offline() { return this.status === 0; }
}

export interface RequestOpts {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  raw?: boolean;
  auth?: boolean;
  keepalive?: boolean;
}

export async function request<T = unknown>(path: string, opts: RequestOpts = {}): Promise<T> {
  const headers: Record<string, string> = { [CLIENT_HEADER]: platform.clientName, ...(opts.headers ?? {}) };
  const token = opts.auth === false ? null : getToken();
  if (token) headers.authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (opts.body instanceof Blob || opts.body instanceof ArrayBuffer || opts.body instanceof Uint8Array) {
    body = opts.body as BodyInit;
    headers['content-type'] ??= 'application/octet-stream';
  } else if (opts.body !== undefined) {
    body = JSON.stringify(opts.body);
    headers['content-type'] = 'application/json';
  }
  let res: Response;
  try {
    res = await fetch(absolute(path), { method: opts.method ?? (body ? 'POST' : 'GET'), headers, body, signal: opts.signal, keepalive: opts.keepalive });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiRequestError(0, 'offline', 'You appear to be offline.');
  }
  if (opts.raw) {
    if (!res.ok) throw await toError(res);
    return res as unknown as T;
  }
  if (!res.ok) throw await toError(res);
  if (res.status === 204) return undefined as T;
  const ct = res.headers.get('content-type') ?? '';
  return (ct.includes('json') ? res.json() : res.text()) as Promise<T>;
}

async function toError(res: Response): Promise<ApiRequestError> {
  let e: Partial<ApiError> = {};
  try { e = await res.json(); } catch { /* not json */ }
  if (res.status === 401 && e.error === 'unauthorized') window.dispatchEvent(new CustomEvent('scape:unauthorized'));
  return new ApiRequestError(res.status, e.error ?? 'http_' + res.status, e.message ?? res.statusText);
}

export const api = {
  get: <T>(p: string, o?: RequestOpts) => request<T>(p, { ...o, method: 'GET' }),
  post: <T>(p: string, body?: unknown, o?: RequestOpts) => request<T>(p, { ...o, method: 'POST', body: body ?? {} }),
  put: <T>(p: string, body?: unknown, o?: RequestOpts) => request<T>(p, { ...o, method: 'PUT', body }),
  patch: <T>(p: string, body?: unknown, o?: RequestOpts) => request<T>(p, { ...o, method: 'PATCH', body }),
  del: <T>(p: string, body?: unknown, o?: RequestOpts) => request<T>(p, { ...o, method: 'DELETE', body }),
};

// ---------------------------------------------------------------- uploads
const PART = 8 * 1024 * 1024; // multiple of the server's 256 KiB chunk size

export interface UploadProgress { loaded: number; total: number }

/**
 * Resumable upload. Parts are retried with exponential backoff; if the
 * connection drops the server's received offset is re-read and the upload
 * continues from there. `resume` lets a persisted upload pick up later.
 */
export async function uploadFile(
  file: Blob,
  filename: string,
  opts: {
    kind?: 'audio' | 'image';
    hints?: { audio?: AudioInfo | null; peaks?: number[] | null };
    onProgress?: (p: UploadProgress) => void;
    signal?: AbortSignal;
    resume?: { uploadId: string } | null;
    onSession?: (uploadId: string) => void;
  } = {},
): Promise<UploadResponse> {
  let uploadId = opts.resume?.uploadId ?? null;
  let received = 0;
  if (uploadId) {
    try {
      received = (await api.get<{ received: number }>(`/api/uploads/${uploadId}`)).received;
    } catch (e) {
      if ((e as ApiRequestError).status === 404) uploadId = null; else throw e;
    }
  }
  if (!uploadId) {
    const s = await api.post<{ uploadId: string; chunkSize: number }>('/api/uploads', { filename, size: file.size, mime: file.type || undefined, kind: opts.kind ?? 'audio' });
    uploadId = s.uploadId;
    opts.onSession?.(uploadId);
  }
  let attempt = 0;
  while (received < file.size) {
    if (opts.signal?.aborted) throw new DOMException('Upload canceled', 'AbortError');
    const part = file.slice(received, Math.min(file.size, received + PART));
    try {
      const r = await request<{ received: number }>(`/api/uploads/${uploadId}?offset=${received}`, { method: 'PUT', body: part, signal: opts.signal });
      received = r.received;
      attempt = 0;
      opts.onProgress?.({ loaded: received, total: file.size });
    } catch (e) {
      const err = e as ApiRequestError;
      if (err.name === 'AbortError') throw e;
      if (err.status === 409 && err.code === 'offset_mismatch') { received = Number(err.message) || 0; continue; }
      if (err.status && err.status < 500 && err.status !== 408 && err.status !== 429) throw e;
      attempt++;
      if (attempt > 8) throw e;
      await new Promise((r) => setTimeout(r, Math.min(30_000, 500 * 2 ** attempt)));
      try { received = (await api.get<{ received: number }>(`/api/uploads/${uploadId}`)).received; } catch { /* still offline */ }
    }
  }
  return api.post<UploadResponse>(`/api/uploads/${uploadId}/complete`, { audio: opts.hints?.audio ?? undefined, peaks: opts.hints?.peaks ?? undefined });
}

/** Single request upload for images. */
export async function uploadImage(file: Blob, filename: string): Promise<UploadResponse> {
  return request<UploadResponse>(`/api/blobs?filename=${encodeURIComponent(filename)}&kind=image`, { method: 'POST', body: file, headers: { 'content-type': file.type || 'application/octet-stream' } });
}
