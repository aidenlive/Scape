import {
  SYNC_TABLES, type SyncOp, type SyncPullResult, type SyncPushResult, type SyncTable, type Notification,
} from '@aidenlive/scape-core';
import { api, absolute, getToken, ApiRequestError } from './api';
import { localDB, type OutboxEntry } from './db';
import { store } from './store';
import { toast } from './toast';
import { platform } from './platform';

/**
 * Offline-first sync engine.
 *  - Local writes are applied immediately and appended to the outbox.
 *  - push(): sends the outbox in order; the server applies ops idempotently.
 *  - pull(): fetches changes after the last known revision.
 *  - A server-sent event stream asks us to pull when collaborators change data.
 */
let pushing = false;
let pulling: Promise<void> | null = null;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let eventsAbort: AbortController | null = null;
let stopped = true;
const notificationListeners = new Set<(n: Notification | null) => void>();
const stemListeners = new Set<(d: { jobId: string; progress: number }) => void>();

export function onNotification(fn: (n: Notification | null) => void) {
  notificationListeners.add(fn);
  return () => { notificationListeners.delete(fn); };
}
export function onStemProgress(fn: (d: { jobId: string; progress: number }) => void) {
  stemListeners.add(fn);
  return () => { stemListeners.delete(fn); };
}

export async function loadLocal() {
  const db = localDB();
  for (const t of SYNC_TABLES) store.putMany(t, (await db.getAll(t)) as never[]);
  store.putUsers(((await db.get('meta', 'users')) as never[]) ?? []);
  store.setSession({ pendingOps: await db.count('outbox') });
}

export async function enqueue(op: SyncOp) {
  const db = localDB();
  await db.add('outbox', { op } satisfies OutboxEntry);
  store.setSession({ pendingOps: store.session().pendingOps + 1 });
  schedulePush();
}

export function schedulePush(delay = 250) {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => { void push(); }, delay);
}

export async function push(): Promise<void> {
  if (pushing || stopped || !store.session().online) return;
  pushing = true;
  store.setSession({ syncing: true });
  let needsFullPull = false;
  try {
    const db = localDB();
    for (;;) {
      const entries = (await db.getAll('outbox', null, 200)) as (OutboxEntry & { seq: number })[];
      if (!entries.length) break;
      const res = await api.post<SyncPushResult>('/api/sync/push', { ops: entries.map((e) => e.op) });
      const done = new Set([...res.applied, ...res.rejected.map((r) => r.opId)]);
      const tx = db.transaction('outbox', 'readwrite');
      for (const e of entries) if (done.has(e.op.opId)) await tx.store.delete(e.seq);
      await tx.done;
      for (const r of res.rejected) {
        needsFullPull = true;
        if (!r.reason.startsWith('stale')) toast(r.reason.replace(/^[a-z_]+: /, ''), { tone: 'error' });
      }
      store.setSession({ pendingOps: await db.count('outbox') });
      if (done.size < entries.length) break; // server skipped some; try later
    }
  } catch (e) {
    if (!(e instanceof ApiRequestError && e.offline)) console.warn('[sync] push failed', e);
    else store.setSession({ online: false });
  } finally {
    pushing = false;
    store.setSession({ syncing: false });
  }
  await pull(needsFullPull);
}

export function pull(full = false): Promise<void> {
  if (stopped) return Promise.resolve();
  if (pulling && !full) return pulling;
  const run = async () => {
    const db = localDB();
    let since = full ? 0 : (((await db.get('meta', 'rev')) as number | undefined) ?? 0);
    store.setSession({ syncing: true });
    try {
      for (let page = 0; page < 1000; page++) {
        const res = await api.get<SyncPullResult>(`/api/sync/pull?since=${since}`);
        await apply(res);
        since = res.rev;
        await db.put('meta', since, 'rev');
        if (!res.more) break;
      }
      store.setSession({ online: true, lastSync: Date.now() });
    } catch (e) {
      if (e instanceof ApiRequestError && e.offline) store.setSession({ online: false });
      else console.warn('[sync] pull failed', e);
    } finally {
      store.setSession({ syncing: false });
    }
  };
  pulling = run().finally(() => { pulling = null; });
  return pulling;
}

async function apply(res: SyncPullResult) {
  const db = localDB();
  // Records with local, unsent edits keep the local copy until pushed.
  const pendingIds = new Set(((await db.getAll('outbox')) as OutboxEntry[]).map((e) => `${e.op.table}:${e.op.record.id}`));
  const tx = db.transaction([...SYNC_TABLES], 'readwrite');
  for (const t of SYNC_TABLES) {
    const recs = res.changes[t] as (Record<string, unknown> & { id: string })[] | undefined;
    if (!recs?.length) continue;
    const s = tx.objectStore(t);
    const keep: never[] = [];
    for (const r of recs) {
      if (pendingIds.has(`${t}:${r.id}`)) continue;
      if (r.purged) {
        await s.delete(r.id);
        store.remove(t, r.id);
      } else {
        await s.put(r);
        keep.push(r as never);
      }
    }
    store.putMany(t as SyncTable, keep);
  }
  await tx.done;
  if (res.users.length) {
    store.putUsers(res.users);
    await db.put('meta', [...store.users.values()], 'users');
  }
}

/** Drop local records the server no longer shows us (left a project, purged elsewhere). */
export async function reconcile() {
  try {
    // Records written after this moment may be missing from the snapshot.
    const asked = Date.now();
    const res = await api.get<{ ids: Record<string, string[]> }>('/api/sync/ids');
    const db = localDB();
    const pendingIds = new Set(((await db.getAll('outbox')) as OutboxEntry[]).map((e) => `${e.op.table}:${e.op.record.id}`));
    for (const t of SYNC_TABLES) {
      const visible = new Set(res.ids[t] ?? []);
      for (const [id, rec] of [...store.table(t).entries()]) {
        const r = rec as { rev?: number; updatedAt?: number };
        if (!r.rev || (r.updatedAt ?? 0) >= asked - 5000) continue;
        if (!visible.has(id) && !pendingIds.has(`${t}:${id}`)) {
          await db.delete(t, id);
          store.remove(t, id);
        }
      }
    }
  } catch { /* offline: try again later */ }
}

/** Server-sent events over fetch, so the bearer token stays in a header. */
async function listen() {
  let backoff = 1000;
  while (!stopped) {
    eventsAbort = new AbortController();
    try {
      const res = await fetch(absolute('/api/events'), { headers: { authorization: `Bearer ${getToken()}`, 'x-scape-client': platform.clientName }, signal: eventsAbort.signal });
      if (!res.ok || !res.body) throw new Error('events ' + res.status);
      store.setSession({ online: true });
      backoff = 1000;
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        let idx;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          const ev = /^event: (.+)$/m.exec(block)?.[1];
          const data = /^data: (.*)$/m.exec(block)?.[1];
          if (!ev) continue;
          const payload = data ? JSON.parse(data) : null;
          if (ev === 'sync') {
            if (payload?.prune) void reconcile();
            if (payload?.settings) window.dispatchEvent(new CustomEvent('scape:settings-changed'));
            void pull();
          } else if (ev === 'notification') for (const l of notificationListeners) l(payload);
          else if (ev === 'stem_progress') for (const l of stemListeners) l(payload);
        }
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
    if (stopped) return;
    await new Promise((r) => setTimeout(r, backoff));
    backoff = Math.min(backoff * 2, 30_000);
  }
}

const onOnline = () => { store.setSession({ online: true }); void push(); };
const onOffline = () => store.setSession({ online: false });
const onVisible = () => { if (document.visibilityState === 'visible') void push(); };
let interval: ReturnType<typeof setInterval> | null = null;

export async function startSync() {
  stopped = false;
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  document.addEventListener('visibilitychange', onVisible);
  interval = setInterval(() => { void push(); }, 60_000);
  await push();
  void reconcile();
  void listen();
}

export function stopSync() {
  stopped = true;
  eventsAbort?.abort();
  window.removeEventListener('online', onOnline);
  window.removeEventListener('offline', onOffline);
  document.removeEventListener('visibilitychange', onVisible);
  if (interval) clearInterval(interval);
}
