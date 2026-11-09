import { useEffect, useState, useSyncExternalStore } from 'react';
import { request } from './api';
import { deviceKey, hasLocalDB, localDB, type CachedAudio } from './db';
import { store } from './store';

/**
 * Offline audio: downloaded files are encrypted with a device-bound,
 * non-extractable AES-GCM key before they touch IndexedDB.
 */
const urls = new Map<string, string>();
const offlineKeys = new Set<string>();
const inflight = new Map<string, Promise<void>>();
const progress = new Map<string, number>();
const listeners = new Set<() => void>();
let snapshot = 0;
const notify = () => { snapshot++; for (const l of listeners) l(); };

export async function loadOfflineIndex() {
  offlineKeys.clear();
  const keys = (await localDB().getAllKeys('audio')) as string[];
  for (const k of keys) offlineKeys.add(k);
  notify();
}

export function isOffline(blobId: string | null | undefined): boolean {
  return !!blobId && offlineKeys.has(blobId);
}

export function useOfflineState(blobId: string | null | undefined): { offline: boolean; progress: number | null } {
  useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => snapshot);
  return { offline: isOffline(blobId), progress: blobId ? progress.get(blobId) ?? null : null };
}

export async function putAudio(blobId: string, data: Blob | ArrayBuffer, mime: string, pinned: boolean) {
  const key = await deviceKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = data instanceof Blob ? await data.arrayBuffer() : data;
  const enc = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain);
  const rec: CachedAudio = { key: blobId, iv, data: enc, mime, size: plain.byteLength, at: Date.now(), lastPlayed: Date.now(), pinned };
  await localDB().put('audio', rec);
  offlineKeys.add(blobId);
  notify();
  void enforceLimit();
}

/** Object URL for locally stored audio, or null. */
export async function localAudioUrl(blobId: string): Promise<string | null> {
  const existing = urls.get(blobId);
  if (existing) return existing;
  if (!hasLocalDB() || !offlineKeys.has(blobId)) return null;
  const rec = (await localDB().get('audio', blobId)) as CachedAudio | undefined;
  if (!rec) return null;
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: rec.iv as BufferSource }, await deviceKey(), rec.data);
    const url = URL.createObjectURL(new Blob([plain], { type: rec.mime }));
    urls.set(blobId, url);
    // Keep at most a handful of decrypted files in memory.
    if (urls.size > 6) {
      const [k, u] = urls.entries().next().value as [string, string];
      URL.revokeObjectURL(u);
      urls.delete(k);
    }
    void localDB().put('audio', { ...rec, lastPlayed: Date.now() });
    return url;
  } catch {
    return null;
  }
}

export async function localAudioData(blobId: string): Promise<ArrayBuffer | null> {
  if (!hasLocalDB() || !offlineKeys.has(blobId)) return null;
  const rec = (await localDB().get('audio', blobId)) as CachedAudio | undefined;
  if (!rec) return null;
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: rec.iv as BufferSource }, await deviceKey(), rec.data);
}

/** Download the playable lossless rendition of a blob for offline listening. */
export function makeOffline(blobId: string, pinned = true): Promise<void> {
  if (offlineKeys.has(blobId)) {
    if (pinned) return localDB().get('audio', blobId).then((r) => { if (r && !r.pinned) return localDB().put('audio', { ...r, pinned: true }).then(() => undefined); });
    return Promise.resolve();
  }
  const existing = inflight.get(blobId);
  if (existing) return existing;
  const p = (async () => {
    progress.set(blobId, 0);
    notify();
    const res = await request<Response>(`/api/blobs/${blobId}?r=lossless`, { raw: true });
    const total = Number(res.headers.get('content-length') ?? 0);
    const reader = res.body!.getReader();
    const parts: Uint8Array[] = [];
    let loaded = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      parts.push(value);
      loaded += value.length;
      if (total) { progress.set(blobId, loaded / total); notify(); }
    }
    await putAudio(blobId, new Blob(parts as BlobPart[]), res.headers.get('content-type') ?? 'audio/wav', pinned);
  })().finally(() => {
    inflight.delete(blobId);
    progress.delete(blobId);
    notify();
  });
  inflight.set(blobId, p);
  return p;
}

export async function removeOffline(blobId: string) {
  await localDB().delete('audio', blobId);
  offlineKeys.delete(blobId);
  const u = urls.get(blobId);
  if (u) { URL.revokeObjectURL(u); urls.delete(blobId); }
  notify();
}

export async function offlineUsage(): Promise<{ bytes: number; files: number; pinned: number }> {
  let bytes = 0, files = 0, pinned = 0;
  let cursor = await localDB().transaction('audio').store.openCursor();
  while (cursor) {
    const r = cursor.value as CachedAudio;
    bytes += r.size; files++; if (r.pinned) pinned++;
    cursor = await cursor.continue();
  }
  return { bytes, files, pinned };
}

export async function clearOffline(onlyUnpinned = false) {
  const db = localDB();
  let cursor = await db.transaction('audio', 'readwrite').store.openCursor();
  while (cursor) {
    if (!onlyUnpinned || !(cursor.value as CachedAudio).pinned) {
      offlineKeys.delete(cursor.key as string);
      await cursor.delete();
    }
    cursor = await cursor.continue();
  }
  for (const u of urls.values()) URL.revokeObjectURL(u);
  urls.clear();
  notify();
}

/** Evict least-recently-played unpinned audio beyond the storage limit. */
async function enforceLimit() {
  const limit = store.session().settings.offline.storageLimitMb * 1024 * 1024;
  const db = localDB();
  const all = ((await db.getAll('audio')) as CachedAudio[]).sort((a, b) => a.lastPlayed - b.lastPlayed);
  let total = all.reduce((s, r) => s + r.size, 0);
  for (const r of all) {
    if (total <= limit) break;
    if (r.pinned) continue;
    await removeOffline(r.key);
    total -= r.size;
  }
}

// ------------------------------------------------------------------ images
const imageUrls = new Map<string, string>();
const imageLoads = new Map<string, Promise<string | null>>();

export function imageUrl(blobId: string): Promise<string | null> {
  const hit = imageUrls.get(blobId);
  if (hit) return Promise.resolve(hit);
  const loading = imageLoads.get(blobId);
  if (loading) return loading;
  const p = (async () => {
    if (!hasLocalDB()) return null;
    const db = localDB();
    let blob = (await db.get('images', blobId)) as Blob | undefined;
    if (!blob) {
      try {
        const res = await request<Response>(`/api/blobs/${blobId}`, { raw: true });
        blob = await res.blob();
        await db.put('images', blob, blobId);
      } catch {
        return null;
      }
    }
    const url = URL.createObjectURL(blob);
    imageUrls.set(blobId, url);
    return url;
  })().finally(() => imageLoads.delete(blobId));
  imageLoads.set(blobId, p);
  return p;
}

export async function putImage(blobId: string, blob: Blob) {
  await localDB().put('images', blob, blobId);
}

export function useImage(blobId: string | null | undefined, direct?: string | null): string | null {
  const [url, setUrl] = useState<string | null>(() => (direct ? direct : blobId ? imageUrls.get(blobId) ?? null : null));
  useEffect(() => {
    if (direct) { setUrl(direct); return; }
    if (!blobId) { setUrl(null); return; }
    let alive = true;
    void imageUrl(blobId).then((u) => { if (alive) setUrl(u); });
    return () => { alive = false; };
  }, [blobId, direct]);
  return url;
}
