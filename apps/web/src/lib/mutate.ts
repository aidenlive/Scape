import {
  newCollection, newCollectionItem, newComment, newFolder, newProject, newTrack, uuid,
  type SyncRecordMap, type SyncTable, type Project, type Track, type Collection, type Comment, type Folder, type Version,
} from '@aidenlive/scape-core';
import { localDB } from './db';
import { enqueue, push } from './sync';
import { store, projectTracks, trackVersions } from './store';
import { api } from './api';
import { toast } from './toast';

/**
 * Local-first writes: update memory + IndexedDB immediately, then queue a
 * patch for the server. Every action here works offline.
 */
export async function write<T extends SyncTable>(table: T, patch: Partial<SyncRecordMap[T]> & { id: string }, full?: SyncRecordMap[T]): Promise<SyncRecordMap[T]> {
  const now = Date.now();
  const prev = store.get(table, patch.id);
  const base = (prev ?? full) as SyncRecordMap[T] | undefined;
  if (!base) throw new Error(`write(${table}) without an existing record or full record`);
  const next = { ...base, ...patch, updatedAt: now } as SyncRecordMap[T];
  store.put(table, next);
  await localDB().put(table, next);
  const record = prev ? { ...patch, id: patch.id } : { ...next };
  delete (record as Record<string, unknown>).rev;
  await enqueue({ opId: uuid(), table, record: record as never, at: now });
  return next;
}

const me = () => {
  const u = store.session().user;
  if (!u) throw new Error('not signed in');
  return u;
};

// ---------------------------------------------------------------- folders
export const createFolder = (name: string, parentId: string | null = null) => {
  const f = newFolder(me().id, name.trim() || 'Untitled folder', parentId);
  return write('folders', f, f);
};
export const updateFolder = (id: string, patch: Partial<Folder>) => write('folders', { ...patch, id });

// --------------------------------------------------------------- projects
export const createProject = (title: string, extra: Partial<Project> = {}) => {
  const p = newProject(me().id, title.trim() || 'Untitled project', extra);
  return write('projects', p, p);
};
export const updateProject = (id: string, patch: Partial<Project>) => write('projects', { ...patch, id });

// ----------------------------------------------------------------- tracks
export const createTrack = (projectId: string, title: string, extra: Partial<Track> = {}) => {
  const existing = projectTracks(projectId);
  const position = existing.length ? Math.max(...existing.map((t) => t.position)) + 1 : 1;
  const t = newTrack(me().id, projectId, title.trim() || 'Untitled', { position, ...extra });
  return write('tracks', t, t);
};
export const updateTrack = (id: string, patch: Partial<Track>) => write('tracks', { ...patch, id });

/** Persist a new manual order; only changed positions are written. */
export async function reorder<T extends 'tracks' | 'projects' | 'collectionItems' | 'collections' | 'folders'>(table: T, orderedIds: string[]) {
  for (let i = 0; i < orderedIds.length; i++) {
    const r = store.get(table, orderedIds[i]) as { position: number } | undefined;
    if (r && r.position !== i + 1) await write(table, { id: orderedIds[i], position: i + 1 } as never);
  }
}

// --------------------------------------------------------------- versions
export const updateVersion = (id: string, patch: Partial<Version>) => write('versions', { ...patch, id });
export const setCurrentVersion = (trackId: string, versionId: string) => write('tracks', { id: trackId, currentVersionId: versionId });

// ------------------------------------------------------------ collections
export const createCollection = (title: string, kind: Collection['kind']) => {
  const c = newCollection(me().id, title.trim() || (kind === 'playlist' ? 'Untitled playlist' : 'Untitled collection'), kind);
  return write('collections', c, c);
};
export const updateCollection = (id: string, patch: Partial<Collection>) => write('collections', { ...patch, id });

export async function addToCollection(collectionId: string, trackIds: string[]) {
  const items = [...store.table('collectionItems').values()].filter((i) => i.collectionId === collectionId && !i.deletedAt);
  let pos = items.length ? Math.max(...items.map((i) => i.position)) + 1 : 1;
  let added = 0;
  for (const trackId of trackIds) {
    if (items.some((i) => i.trackId === trackId)) continue;
    const it = newCollectionItem(collectionId, trackId, pos++);
    (it as unknown as { ownerId: string }).ownerId = me().id;
    await write('collectionItems', it, it);
    added++;
  }
  return added;
}
export const removeFromCollection = (itemId: string) => write('collectionItems', { id: itemId, deletedAt: Date.now() });

// --------------------------------------------------------------- comments
export function addComment(trackId: string, body: string, at: number | null, versionId: string | null, atEnd: number | null = null) {
  const u = me();
  const c: Comment = { ...newComment(trackId, u.id, u.name, body.trim(), at, versionId), atEnd };
  return write('comments', c, c);
}
export const updateComment = (id: string, patch: Partial<Comment>) => write('comments', { ...patch, id });

// ------------------------------------------------------------------ trash
type Trashable = 'projects' | 'tracks' | 'versions' | 'collections' | 'folders';

export async function trash(table: Trashable, id: string, opts: { silent?: boolean } = {}) {
  await write(table, { id, deletedAt: Date.now() } as never);
  if (table === 'versions') {
    // Keep the track pointing at a live version.
    const v = store.get('versions', id)!;
    const t = store.get('tracks', v.trackId);
    if (t?.currentVersionId === id) {
      const rest = trackVersions(t.id);
      await write('tracks', { id: t.id, currentVersionId: rest[rest.length - 1]?.id ?? null });
    }
  }
  if (!opts.silent) toast('Moved to Trash', { action: { label: 'Undo', run: () => void restore(table, id) } });
}

export const restore = (table: Trashable, id: string) => write(table, { id, deletedAt: null } as never);

export async function purge(table: Trashable, id: string) {
  await push();
  await api.post('/api/trash/purge', { table, id });
  store.remove(table, id);
  await localDB().delete(table, id);
}

export async function emptyTrash() {
  await push();
  const r = await api.post<{ purged: number }>('/api/trash/empty');
  for (const t of ['projects', 'tracks', 'versions', 'collections', 'folders'] as const) {
    for (const rec of [...store.table(t).values()]) {
      if (rec.deletedAt && (rec as { ownerId?: string }).ownerId === me().id) {
        store.remove(t, rec.id);
        await localDB().delete(t, rec.id);
      }
    }
  }
  return r.purged;
}

/** Duplicate a project's structure (tracks + version references, not audio). */
export async function duplicateProject(id: string) {
  const p = store.get('projects', id);
  if (!p) return;
  const copy = await createProject(`${p.title} (copy)`, { artist: p.artist, description: p.description, artworkBlobId: p.artworkBlobId, color: p.color, folderId: p.ownerId === me().id ? p.folderId : null });
  for (const t of projectTracks(id)) {
    const nt = await createTrack(copy.id, t.title, { bpm: t.bpm, musicalKey: t.musicalKey, tags: t.tags, notes: t.notes, position: t.position });
    let current: string | null = null;
    for (const v of trackVersions(t.id)) {
      if (!v.blobId) continue;
      const nv = { ...v, id: uuid(), trackId: nt.id, createdAt: v.createdAt, updatedAt: Date.now(), rev: 0, parentVersionId: v.id };
      // Blob ownership is checked server-side; only your own uploads can be re-referenced.
      if (v.ownerId !== me().id) continue;
      await write('versions', nv, nv);
      if (v.id === t.currentVersionId) current = nv.id;
    }
    if (current) await write('tracks', { id: nt.id, currentVersionId: current });
  }
  return copy;
}
