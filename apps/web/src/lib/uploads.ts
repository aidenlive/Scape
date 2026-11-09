import { useSyncExternalStore } from 'react';
import {
  isAudioFilename, mimeForFilename, nextVersionLabel, songKey, titleFromFilename, uuid, type Version, type VersionSource,
} from '@aidenlive/scape-core';
import { analyzeFile } from '../audio/analyze';
import { uploadFile } from './api';
import { localDB, type PendingUpload } from './db';
import { createProject, createTrack, write } from './mutate';
import { putAudio } from './offline';
import { projectTracks, store, trackVersions } from './store';
import { toast } from './toast';

/**
 * Imports are local-first: the file is analysed (waveform, duration), stored
 * in IndexedDB and immediately playable; the upload runs in the background
 * and resumes after reloads or connectivity loss.
 */
interface UploadState { id: string; versionId: string; filename: string; loaded: number; total: number; status: 'queued' | 'uploading' | 'done' | 'error'; error?: string }

const states = new Map<string, UploadState>();
let snapshot: UploadState[] = [];
const listeners = new Set<() => void>();
const publish = () => { snapshot = [...states.values()]; for (const l of listeners) l(); };
const controllers = new Map<string, AbortController>();
let running = 0;
const MAX_PARALLEL = 2;

export function useUploads(): UploadState[] {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => snapshot);
}

export function pendingFor(versionId: string): UploadState | undefined {
  return [...states.values()].find((s) => s.versionId === versionId);
}

export async function pendingFile(versionId: string): Promise<Blob | null> {
  const all = (await localDB().getAll('pending')) as PendingUpload[];
  return all.find((p) => p.versionId === versionId)?.file ?? null;
}

export interface ImportTarget { projectId?: string; trackId?: string; newProjectTitle?: string; source?: VersionSource; parentVersionId?: string | null; label?: string }

export async function importFiles(files: File[] | { file: Blob; name: string }[], target: ImportTarget = {}): Promise<{ projectId: string; trackIds: string[] }> {
  const list = (files as (File | { file: Blob; name: string })[]).map((f) => (f instanceof File ? { file: f as Blob, name: f.name } : f)).filter((f) => isAudioFilename(f.name) || f.file.type.startsWith('audio/'));
  if (!list.length) {
    toast('Those files are not audio Scape can import.', { tone: 'error' });
    return { projectId: target.projectId ?? '', trackIds: [] };
  }
  let projectId = target.projectId ?? store.get('tracks', target.trackId)?.projectId;
  if (!projectId) {
    const title = target.newProjectTitle ?? (list.length === 1 ? titleFromFilename(list[0].name) : `Uploads · ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`);
    projectId = (await createProject(title)).id;
  }
  const trackIds: string[] = [];
  const byKey = new Map(projectTracks(projectId).map((t) => [songKey(t.title), t.id]));
  for (const { file, name } of list) {
    let trackId = target.trackId;
    if (!trackId) {
      const key = songKey(name);
      trackId = byKey.get(key);
      if (!trackId) {
        trackId = (await createTrack(projectId, titleFromFilename(name))).id;
        byKey.set(key, trackId);
      }
    }
    await addVersionFromFile(trackId, file, name, target);
    if (!trackIds.includes(trackId)) trackIds.push(trackId);
  }
  return { projectId, trackIds };
}

export async function addVersionFromFile(trackId: string, file: Blob, filename: string, target: ImportTarget = {}): Promise<Version> {
  const user = store.session().user!;
  const { audio, peaks } = await analyzeFile(file, filename);
  const now = Date.now();
  const v: Version = {
    id: uuid(), trackId, ownerId: user.id, label: target.label ?? nextVersionLabel(trackVersions(trackId)),
    blobId: null, filename, mime: file.type || mimeForFilename(filename), size: file.size, audio, peaks: peaks ?? [],
    trimStart: 0, trimEnd: null, notes: '', source: target.source ?? 'upload', parentVersionId: target.parentVersionId ?? null,
    createdAt: now, updatedAt: now, deletedAt: null, rev: 0,
  };
  await write('versions', v, v);
  await write('tracks', { id: trackId, currentVersionId: v.id });
  const p: PendingUpload = { id: uuid(), versionId: v.id, trackId, file, filename, size: file.size, uploadId: null, createdAt: now, error: null };
  await localDB().put('pending', p);
  states.set(p.id, { id: p.id, versionId: v.id, filename, loaded: 0, total: file.size, status: 'queued' });
  publish();
  pump();
  return v;
}

/** Resume uploads persisted from a previous session. */
export async function resumeUploads() {
  const all = (await localDB().getAll('pending')) as PendingUpload[];
  for (const p of all) {
    if (!states.has(p.id)) states.set(p.id, { id: p.id, versionId: p.versionId, filename: p.filename, loaded: 0, total: p.size, status: 'queued' });
  }
  publish();
  pump();
}

export function cancelUpload(id: string) {
  controllers.get(id)?.abort();
}

function pump() {
  if (!store.session().online) return;
  const queued = [...states.values()].filter((s) => s.status === 'queued');
  while (running < MAX_PARALLEL && queued.length) {
    const s = queued.shift()!;
    running++;
    void run(s.id).finally(() => { running--; pump(); });
  }
}

if (typeof window !== 'undefined') window.addEventListener('online', () => setTimeout(pump, 500));

async function run(id: string) {
  const db = localDB();
  const p = (await db.get('pending', id)) as PendingUpload | undefined;
  const s = states.get(id);
  if (!p || !s) { states.delete(id); publish(); return; }
  const version = store.get('versions', p.versionId);
  if (!version || version.deletedAt) {
    await db.delete('pending', id);
    states.delete(id);
    publish();
    return;
  }
  const ac = new AbortController();
  controllers.set(id, ac);
  s.status = 'uploading';
  publish();
  try {
    const res = await uploadFile(p.file, p.filename, {
      hints: { audio: version.audio, peaks: version.peaks.length ? version.peaks : null },
      signal: ac.signal,
      resume: p.uploadId ? { uploadId: p.uploadId } : null,
      onSession: (uploadId) => { void db.put('pending', { ...p, uploadId }); },
      onProgress: ({ loaded, total }) => { s.loaded = loaded; s.total = total; publish(); },
    });
    await write('versions', {
      id: version.id, blobId: res.blobId, size: res.size,
      ...(res.audio ? { audio: res.audio } : {}),
      ...(res.peaks && !version.peaks.length ? { peaks: res.peaks } : {}),
    });
    // The original stays playable offline without re-downloading.
    try { await putAudio(res.blobId, p.file, p.file.type || version.mime, false); } catch { /* quota */ }
    await db.delete('pending', id);
    s.status = 'done';
    s.loaded = s.total;
    publish();
    setTimeout(() => { states.delete(id); publish(); }, 4000);
  } catch (e) {
    if ((e as Error).name === 'AbortError') {
      await db.delete('pending', id);
      states.delete(id);
      publish();
      return;
    }
    const offline = (e as { status?: number }).status === 0;
    s.status = offline ? 'queued' : 'error';
    s.error = (e as Error).message;
    publish();
    if (!offline) toast(`Upload failed: ${p.filename} — ${s.error}`, { tone: 'error', action: { label: 'Retry', run: () => { s.status = 'queued'; publish(); pump(); } } });
  } finally {
    controllers.delete(id);
  }
}
