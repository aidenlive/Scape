import { useMemo, useSyncExternalStore } from 'react';
import {
  DEFAULT_SETTINGS, SYNC_TABLES, type PublicUser, type Settings, type SyncRecordMap, type SyncTable, type User,
} from '@aidenlive/scape-core';

/**
 * In-memory mirror of the local database. Writes go through `mutate.ts`,
 * which persists to IndexedDB and queues sync ops; this module only holds
 * state and notifies subscribers.
 */
type Tables = { [K in SyncTable]: Map<string, SyncRecordMap[K]> };

export interface SessionState {
  status: 'loading' | 'signedOut' | 'ready';
  user: User | null;
  settings: Settings;
  online: boolean;
  syncing: boolean;
  lastSync: number | null;
  pendingOps: number;
  serverFeatures: { ffmpeg: boolean; stems: boolean; stemModels: string[]; maxUploadBytes: number } | null;
}

const tables = Object.fromEntries(SYNC_TABLES.map((t) => [t, new Map()])) as unknown as Tables;
const users = new Map<string, PublicUser>();
let session: SessionState = {
  status: 'loading', user: null, settings: DEFAULT_SETTINGS, online: typeof navigator === 'undefined' ? true : navigator.onLine,
  syncing: false, lastSync: null, pendingOps: 0, serverFeatures: null,
};

let version = 0;
const listeners = new Set<() => void>();
let scheduled = false;

function emit() {
  version++;
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    for (const l of listeners) l();
  });
}

export const store = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => { listeners.delete(l); };
  },
  version: () => version,

  table<T extends SyncTable>(t: T): Map<string, SyncRecordMap[T]> {
    return tables[t] as Map<string, SyncRecordMap[T]>;
  },
  get<T extends SyncTable>(t: T, id: string | null | undefined): SyncRecordMap[T] | undefined {
    return id ? (tables[t] as Map<string, SyncRecordMap[T]>).get(id) : undefined;
  },
  put<T extends SyncTable>(t: T, rec: SyncRecordMap[T]) {
    (tables[t] as Map<string, SyncRecordMap[T]>).set(rec.id, rec);
    emit();
  },
  putMany<T extends SyncTable>(t: T, recs: SyncRecordMap[T][]) {
    const m = tables[t] as Map<string, SyncRecordMap[T]>;
    for (const r of recs) m.set(r.id, r);
    if (recs.length) emit();
  },
  remove(t: SyncTable, id: string) {
    if (tables[t].delete(id)) emit();
  },
  clear() {
    for (const t of SYNC_TABLES) tables[t].clear();
    users.clear();
    emit();
  },

  users,
  putUsers(list: PublicUser[]) {
    for (const u of list) users.set(u.id, u);
    if (list.length) emit();
  },
  userName(id: string | null | undefined): string {
    if (!id) return 'Guest';
    if (id === session.user?.id) return session.user.name;
    return users.get(id)?.name ?? 'Collaborator';
  },

  session: () => session,
  setSession(patch: Partial<SessionState>) {
    session = { ...session, ...patch };
    emit();
  },
};

/** Re-render when the store changes; compute derived data with `fn`. */
export function useStore<T>(fn: () => T, deps: unknown[] = []): T {
  const v = useSyncExternalStore(store.subscribe, store.version, store.version);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(fn, [v, ...deps]);
}

export function useSession(): SessionState {
  return useSyncExternalStore(store.subscribe, store.session, store.session);
}

export function useSettings(): Settings {
  return useSession().settings;
}

// ---------------------------------------------------------------- queries
export const live = <T extends { deletedAt: number | null }>(r: T | undefined): r is T => !!r && !r.deletedAt;

export function projectTracks(projectId: string) {
  return [...store.table('tracks').values()].filter((t) => t.projectId === projectId && !t.deletedAt).sort((a, b) => a.position - b.position);
}

export function trackVersions(trackId: string) {
  return [...store.table('versions').values()].filter((v) => v.trackId === trackId && !v.deletedAt).sort((a, b) => a.createdAt - b.createdAt);
}

export function currentVersion(trackId: string) {
  const t = store.get('tracks', trackId);
  const vs = trackVersions(trackId);
  return (t?.currentVersionId ? vs.find((v) => v.id === t.currentVersionId) : undefined) ?? vs[vs.length - 1];
}

export function roleFor(projectId: string | null | undefined): 'owner' | 'editor' | 'commenter' | 'viewer' | null {
  const p = store.get('projects', projectId);
  const me = session.user?.id;
  if (!p || !me) return null;
  if (p.ownerId === me) return 'owner';
  const m = [...store.table('members').values()].find((x) => x.projectId === p.id && x.userId === me && x.status === 'active' && !x.deletedAt);
  return m?.role ?? null;
}

export function trackArtwork(trackId: string): string | null {
  const t = store.get('tracks', trackId);
  if (!t) return null;
  return t.artworkBlobId ?? store.get('projects', t.projectId)?.artworkBlobId ?? null;
}
