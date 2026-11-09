import { engine, onPlayerChange, type QueueItem } from '../audio/engine';
import { installNativeMedia } from '../audio/nativeMedia';
import { api, absolute } from './api';
import { imageUrl, isOffline, localAudioUrl, makeOffline } from './offline';
import { currentVersion, store, trackArtwork } from './store';
import { pendingFile } from './uploads';

/** Glue between the engine and the signed-in library. */
const urlCache = new Map<string, { url: string; exp: number; quality: string }>();
const objectUrls = new Map<string, string>();

export async function streamUrlFor(blobId: string, quality: 'lossless' | 'high' | 'original' = store.session().settings.playback.streamingQuality): Promise<string> {
  const hit = urlCache.get(blobId);
  if (hit && hit.quality === quality && hit.exp - Date.now() > 10 * 60_000) return hit.url;
  const r = await api.post<{ url: string; expiresAt: number }>('/api/stream-url', { blobId, quality });
  const url = absolute(r.url);
  urlCache.set(blobId, { url, exp: r.expiresAt, quality });
  return url;
}

export function installLibraryPlayback() {
  engine.resolver = async (item, stemBlobId) => {
    const blobId = stemBlobId ?? store.get('versions', item.versionId)?.blobId ?? null;
    if (!blobId) {
      // Not uploaded yet: play the local file straight from IndexedDB.
      const cached = objectUrls.get(item.versionId);
      if (cached) return { url: cached, kind: 'local' };
      const file = await pendingFile(item.versionId);
      if (!file) throw new Error('This version is still uploading from another device.');
      const url = URL.createObjectURL(file);
      objectUrls.set(item.versionId, url);
      return { url, kind: 'local' };
    }
    if (isOffline(blobId)) {
      const url = await localAudioUrl(blobId);
      if (url) return { url, kind: 'offline' };
    }
    if (!store.session().online) throw new Error('You are offline and this track is not downloaded.');
    const url = await streamUrlFor(blobId);
    const s = store.session().settings.offline;
    if (s.autoDownloadPlayed && !stemBlobId) void makeOffline(blobId, false).catch(() => {});
    return { url, kind: 'stream' };
  };

  engine.reporter = ({ playId, versionId, seconds, completed }) => {
    const v = store.get('versions', versionId);
    if (!v?.blobId) return;
    const body = { id: playId, versionId, seconds, completed };
    api.post('/api/plays', body, { keepalive: true }).catch(() => queuePlay(body));
  };

  window.addEventListener('online', flushPlays);
  installNativeMedia(onPlayerChange);
}

// Plays made offline are delivered later.
const PLAYS_KEY = 'scape.pendingPlays';
function queuePlay(p: object) {
  try {
    const q = JSON.parse(localStorage.getItem(PLAYS_KEY) ?? '[]');
    q.push(p);
    localStorage.setItem(PLAYS_KEY, JSON.stringify(q.slice(-500)));
  } catch { /* storage full */ }
}
async function flushPlays() {
  let q: object[] = [];
  try { q = JSON.parse(localStorage.getItem(PLAYS_KEY) ?? '[]'); } catch { return; }
  if (!q.length) return;
  localStorage.setItem(PLAYS_KEY, '[]');
  for (const p of q) await api.post('/api/plays', p).catch(() => {});
}

export function queueItemFor(trackId: string, versionId?: string, context?: QueueItem['context']): QueueItem | null {
  const t = store.get('tracks', trackId);
  if (!t) return null;
  const v = versionId ? store.get('versions', versionId) : currentVersion(trackId);
  if (!v) return null;
  const p = store.get('projects', t.projectId);
  const item: QueueItem = {
    trackId, versionId: v.id, title: t.title, artist: p?.artist || store.userName(p?.ownerId), versionLabel: v.label,
    duration: v.audio.duration, trimStart: v.trimStart, trimEnd: v.trimEnd, peaks: v.peaks, context: context ?? (p ? { type: 'project', id: p.id, title: p.title } : null),
  };
  const art = trackArtwork(trackId);
  if (art) void imageUrl(art).then((u) => { if (u) engine.refreshItem(v.id, { artworkUrl: u }); });
  return item;
}

/** Play `trackId` with the surrounding list as the queue. */
export async function playTracks(trackIds: string[], start: string, context?: QueueItem['context'], versionId?: string) {
  const items = trackIds.map((id) => queueItemFor(id, id === start ? versionId : undefined, context)).filter((x): x is QueueItem => !!x);
  const idx = items.findIndex((i) => i.trackId === start);
  if (idx < 0) return;
  const s = engine.state;
  if (s.current?.versionId === items[idx].versionId) { engine.toggle(); return; }
  await engine.setQueue(items, idx);
}

export async function downloadVersion(versionId: string) {
  const r = await api.post<{ url: string; filename: string }>('/api/download-url', { versionId });
  triggerDownload(absolute(r.url), r.filename);
}

export async function downloadStem(stemId: string) {
  const r = await api.post<{ url: string; filename: string }>('/api/download-url', { stemId });
  triggerDownload(absolute(r.url), r.filename);
}

export function triggerDownload(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
