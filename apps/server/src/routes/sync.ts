import type { FastifyInstance } from 'fastify';
import {
  can, CLIENT_WRITABLE, wouldCycle, type SyncOp, type SyncPullResult, type SyncPushResult, type SyncTable,
  type SyncRecordMap, type User, type PublicUser, type Folder, type AudioInfo,
} from '@aidenlive/scape-core';
import { applyTrackArtwork } from '../artwork.ts';
import type { Ctx } from '../context.ts';
import { HttpError, bad, requireUser } from '../http.ts';

type FieldType = 's' | 'n' | 'b' | 's?' | 'n?' | 'ss' | 'ns' | 'audio';

const COMMON: Record<string, FieldType> = { deletedAt: 'n?' };

const FIELDS: Record<string, Record<string, FieldType>> = {
  folders: { ...COMMON, parentId: 's?', name: 's', position: 'n' },
  projects: { ...COMMON, folderId: 's?', title: 's', artist: 's', description: 's', artworkBlobId: 's?', color: 's', releaseDate: 'n?', pinned: 'b', position: 'n' },
  tracks: { ...COMMON, projectId: 's', title: 's', position: 'n', bpm: 'n?', musicalKey: 's?', tags: 'ss', notes: 's', currentVersionId: 's?', starred: 'b', artworkBlobId: 's?' },
  versions: { ...COMMON, trackId: 's', label: 's', blobId: 's?', filename: 's', trimStart: 'n', trimEnd: 'n?', notes: 's', source: 's', parentVersionId: 's?', peaks: 'ns', audio: 'audio', mime: 's', size: 'n' },
  collections: { ...COMMON, kind: 's', title: 's', description: 's', artworkBlobId: 's?', color: 's', position: 'n' },
  collectionItems: { ...COMMON, collectionId: 's', trackId: 's', versionId: 's?', position: 'n' },
  comments: { ...COMMON, trackId: 's', versionId: 's?', body: 's', at: 'n?', atEnd: 'n?', resolved: 'b' },
};

const LIMITS: Record<string, number> = { notes: 100_000, description: 10_000, body: 10_000 };

const DEFAULTS: { [K in SyncTable]?: Partial<SyncRecordMap[K]> } = {
  folders: { parentId: null, name: 'Untitled folder', position: 0 },
  projects: { folderId: null, title: 'Untitled project', artist: '', description: '', artworkBlobId: null, color: 'cover-1', releaseDate: null, pinned: false, position: 0 },
  tracks: { title: 'Untitled', position: 0, bpm: null, musicalKey: null, tags: [], notes: '', currentVersionId: null, starred: false, artworkBlobId: null },
  versions: { label: 'v1', blobId: null, filename: '', mime: 'application/octet-stream', size: 0, peaks: [], trimStart: 0, trimEnd: null, notes: '', source: 'upload', parentVersionId: null },
  collections: { kind: 'collection', title: 'Untitled collection', description: '', artworkBlobId: null, color: 'cover-1', position: 0 },
  collectionItems: { versionId: null, position: 0 },
  comments: { versionId: null, at: null, atEnd: null, resolved: false, shareLinkId: null },
};

function sanitize(table: string, rec: Record<string, unknown>): Record<string, unknown> {
  const spec = FIELDS[table];
  const out: Record<string, unknown> = {};
  for (const [k, t] of Object.entries(spec)) {
    if (!(k in rec)) continue;
    const v = rec[k];
    const fail = () => { throw bad(`${table}.${k} has an invalid value`); };
    switch (t) {
      case 's': if (typeof v !== 'string') fail(); out[k] = (v as string).slice(0, LIMITS[k] ?? 500); break;
      case 's?': if (v !== null && typeof v !== 'string') fail(); out[k] = v === null ? null : (v as string).slice(0, 500); break;
      case 'n': if (typeof v !== 'number' || !Number.isFinite(v)) fail(); out[k] = v; break;
      case 'n?': if (v !== null && (typeof v !== 'number' || !Number.isFinite(v))) fail(); out[k] = v; break;
      case 'b': out[k] = !!v; break;
      case 'ss': if (!Array.isArray(v)) fail(); out[k] = (v as unknown[]).filter((x) => typeof x === 'string').slice(0, 50).map((x) => (x as string).slice(0, 60)); break;
      case 'ns': if (!Array.isArray(v)) fail(); out[k] = (v as unknown[]).slice(0, 20000).map((x) => (typeof x === 'number' && Number.isFinite(x) ? x : 0)); break;
      case 'audio': out[k] = v; break;
    }
  }
  return out;
}

export function syncRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, access } = ctx;

  function scopeFor(table: SyncTable, r: Record<string, unknown>): { ownerId: string; projectId: string | null; parentId: string | null } {
    switch (table) {
      case 'folders': return { ownerId: r.ownerId as string, projectId: null, parentId: (r.parentId as string) ?? null };
      case 'projects': return { ownerId: r.ownerId as string, projectId: r.id as string, parentId: (r.folderId as string) ?? null };
      case 'tracks': return { ownerId: r.ownerId as string, projectId: r.projectId as string, parentId: r.projectId as string };
      case 'versions': {
        const t = db.getRecord('tracks', r.trackId as string);
        return { ownerId: r.ownerId as string, projectId: t?.projectId ?? null, parentId: r.trackId as string };
      }
      case 'comments': {
        const t = db.getRecord('tracks', r.trackId as string);
        const p = t ? db.getRecord('projects', t.projectId) : undefined;
        return { ownerId: (r.authorId as string) ?? p?.ownerId ?? '', projectId: t?.projectId ?? null, parentId: r.trackId as string };
      }
      case 'collections': return { ownerId: r.ownerId as string, projectId: null, parentId: null };
      case 'collectionItems': return { ownerId: r.ownerId as string, projectId: null, parentId: r.collectionId as string };
      default: throw bad(`${table} is not writable`);
    }
  }

  function setBlobRef(blobId: string | null | undefined, table: string, recordId: string, projectId: string | null, ownerId: string, field = '') {
    const tag = field ? `${table}.${field}` : table;
    db.run('DELETE FROM blob_refs WHERE tbl=? AND record_id=?', tag, recordId);
    if (blobId) db.run('INSERT OR IGNORE INTO blob_refs (blob_id,tbl,record_id,project_id,owner_id) VALUES (?,?,?,?,?)', blobId, tag, recordId, projectId, ownerId);
  }

  function checkArtwork(user: User, blobId: unknown) {
    if (blobId && !access.canReadBlob(user.id, blobId as string)) throw bad('Unknown artwork image.');
  }

  /** Validate a merged record against the user's permissions; mutate as needed. */
  function authorize(user: User, table: SyncTable, prev: Record<string, unknown> | undefined, next: Record<string, unknown>) {
    const deleting = next.deletedAt && !prev?.deletedAt;
    switch (table) {
      case 'folders': {
        if (prev && prev.ownerId !== user.id) throw new HttpError(403, 'forbidden', 'Not your folder.');
        if (next.parentId) {
          const parent = db.getRecord('folders', next.parentId as string);
          if (!parent || parent.ownerId !== user.id) throw bad('Unknown parent folder.');
          const all = db.listRecords('folders', 'owner_id=?', user.id) as Folder[];
          if (wouldCycle(all, next.id as string, next.parentId as string)) throw bad('A folder cannot be moved inside itself.');
        }
        break;
      }
      case 'projects': {
        if (prev) {
          const role = access.projectRole(user.id, prev.id as string);
          if (!can(role, 'edit')) throw new HttpError(403, 'forbidden', 'You cannot edit this project.');
          if ((deleting || (prev.deletedAt && !next.deletedAt)) && role !== 'owner') throw new HttpError(403, 'forbidden', 'Only the owner can delete this project.');
          if (next.folderId !== prev.folderId && role !== 'owner') next.folderId = prev.folderId;
        }
        if (next.folderId) {
          const f = db.getRecord('folders', next.folderId as string);
          if (!f || f.ownerId !== next.ownerId) throw bad('Unknown folder.');
        }
        checkArtwork(user, next.artworkBlobId);
        break;
      }
      case 'tracks': {
        const role = access.projectRole(user.id, next.projectId as string);
        if (!prev && !can(role, 'upload')) throw new HttpError(403, 'forbidden', 'You cannot add tracks to this project.');
        if (prev) {
          const prevRole = access.projectRole(user.id, prev.projectId as string);
          const onlyStar = Object.keys(next).every((k) => k === 'starred' || k === 'updatedAt' || next[k] === prev[k]);
          if (!can(prevRole, onlyStar ? 'view' : 'edit')) throw new HttpError(403, 'forbidden', 'You cannot edit this track.');
          if (next.projectId !== prev.projectId && !can(role, 'upload')) throw new HttpError(403, 'forbidden', 'You cannot move tracks into that project.');
        }
        if (next.currentVersionId) {
          const v = db.getRecord('versions', next.currentVersionId as string);
          if (v && v.trackId !== next.id) throw bad('That version belongs to a different track.');
        }
        checkArtwork(user, next.artworkBlobId);
        break;
      }
      case 'versions': {
        const t = db.getRecord('tracks', next.trackId as string);
        if (!t) throw bad('Unknown track.');
        const role = access.projectRole(user.id, t.projectId);
        if (!prev && !can(role, 'upload')) throw new HttpError(403, 'forbidden', 'You cannot upload to this project.');
        if (prev && !can(role, 'edit')) throw new HttpError(403, 'forbidden', 'You cannot edit this version.');
        if (prev && prev.trackId !== next.trackId) throw bad('Versions cannot be moved between tracks.');
        if (next.blobId !== (prev?.blobId ?? null)) {
          if (prev?.blobId) throw bad('A version’s audio cannot be replaced; add a new version instead.');
          const blob = ctx.storage.get(next.blobId as string);
          if (!blob || blob.owner_id !== user.id || blob.status !== 'ready' || blob.kind !== 'audio') throw bad('Unknown or incomplete upload.');
          // Server-measured facts always win over client claims.
          if (blob.audio) next.audio = JSON.parse(blob.audio) as AudioInfo;
          if (blob.peaks && !(Array.isArray(next.peaks) && (next.peaks as number[]).length)) next.peaks = JSON.parse(blob.peaks);
          next.size = blob.size;
          next.mime = blob.mime;
          if (!next.filename) next.filename = blob.filename;
        }
        if (!next.audio || typeof next.audio !== 'object') next.audio = { codec: null, container: null, sampleRate: null, channels: null, bitDepth: null, bitrate: null, duration: 0, lossless: false };
        if (!['upload', 'recording', 'mixdown', 'edit', 'stem'].includes(next.source as string)) next.source = 'upload';
        break;
      }
      case 'comments': {
        const t = db.getRecord('tracks', next.trackId as string);
        if (!t) throw bad('Unknown track.');
        const role = access.projectRole(user.id, t.projectId);
        if (!prev) {
          if (!can(role, 'comment')) throw new HttpError(403, 'forbidden', 'You cannot comment on this track.');
          next.authorId = user.id;
          next.authorName = user.name;
          next.shareLinkId = null;
        } else {
          const isAuthor = prev.authorId === user.id;
          const moderator = can(role, 'edit');
          const changedBody = next.body !== prev.body || next.at !== prev.at || next.atEnd !== prev.atEnd;
          if (changedBody && !isAuthor) throw new HttpError(403, 'forbidden', 'Only the author can edit this note.');
          if (!isAuthor && !moderator) throw new HttpError(403, 'forbidden', 'You cannot change this note.');
          next.authorId = prev.authorId;
          next.authorName = prev.authorName;
          next.trackId = prev.trackId;
        }
        break;
      }
      case 'collections': {
        if (prev && prev.ownerId !== user.id) throw new HttpError(403, 'forbidden', 'Not your collection.');
        if (!['collection', 'playlist'].includes(next.kind as string)) next.kind = 'collection';
        checkArtwork(user, next.artworkBlobId);
        break;
      }
      case 'collectionItems': {
        const c = db.getRecord('collections', next.collectionId as string);
        if (!c || c.ownerId !== user.id) throw new HttpError(403, 'forbidden', 'Not your collection.');
        if (!access.trackRole(user.id, next.trackId as string)) throw bad('Unknown track.');
        if (prev && prev.collectionId !== next.collectionId) throw bad('Items cannot move between collections.');
        break;
      }
    }
  }

  function applyOp(user: User, op: SyncOp): { projectId: string | null; ownerId: string } {
    if (!CLIENT_WRITABLE.includes(op.table)) throw bad(`${op.table} is not writable`);
    if (!op.record || typeof op.record.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(op.record.id)) throw bad('record.id must be a UUID');
    const now = Date.now();
    const at = Math.min(Number(op.at) || now, now + 60_000);
    const prev = db.getRecord(op.table, op.record.id) as Record<string, unknown> | undefined;
    if (prev && at < (prev.updatedAt as number)) throw new HttpError(409, 'stale', 'A newer change exists on the server.');
    const patch = sanitize(op.table, op.record as Record<string, unknown>);
    const next: Record<string, unknown> = prev
      ? { ...prev, ...patch }
      : { ...DEFAULTS[op.table], ...patch, id: op.record.id, ownerId: user.id, createdAt: Math.min(at, now), deletedAt: patch.deletedAt ?? null, rev: 0 };
    if (prev) { next.id = prev.id; next.ownerId = prev.ownerId; next.createdAt = prev.createdAt; }
    // Required parents on create.
    if (!prev) {
      const req: Record<string, string[]> = { tracks: ['projectId'], versions: ['trackId'], comments: ['trackId', 'body'], collectionItems: ['collectionId', 'trackId'] };
      for (const f of req[op.table] ?? []) if (!next[f]) throw bad(`${op.table}.${f} is required`);
    }
    authorize(user, op.table, prev, next);
    next.updatedAt = Math.max(at, ((prev?.updatedAt as number) ?? 0) + 1);
    const scope = scopeFor(op.table, next);
    db.putRecord(op.table, next as never, scope);

    if ('artworkBlobId' in next) setBlobRef(next.artworkBlobId as string | null, op.table, next.id as string, scope.projectId, scope.ownerId, 'artwork');
    if (op.table === 'versions') {
      setBlobRef(next.blobId as string | null, 'versions', next.id as string, scope.projectId, scope.ownerId);
      if (!prev) notifyVersion(user, next);
      // A track with no cover takes the one embedded in its audio.
      if (next.blobId && next.blobId !== prev?.blobId) applyTrackArtwork(ctx, next.trackId as string, ctx.storage.get(next.blobId as string)?.artwork_blob_id ?? null);
    }
    if (op.table === 'tracks' && prev && prev.projectId !== next.projectId) cascadeProject(next.id as string, next.projectId as string);
    if (op.table === 'comments' && !prev) notifyComment(user, next);
    return { projectId: scope.projectId, ownerId: scope.ownerId };
  }

  /** A track moved project: move the scope of everything that hangs off it. */
  function cascadeProject(trackId: string, projectId: string) {
    const versionIds = db.all<{ id: string }>("SELECT id FROM records WHERE tbl='versions' AND parent_id=?", trackId).map((r) => r.id);
    const touch = (tbl: string, where: string, ...p: unknown[]) => {
      for (const r of db.all<{ id: string }>(`SELECT id FROM records WHERE tbl=? AND ${where}`, tbl, ...p)) {
        const rev = db.nextRev();
        db.run("UPDATE records SET project_id=?, rev=?, data=json_set(data,'$.rev',?) WHERE tbl=? AND id=?", projectId, rev, rev, tbl, r.id);
      }
    };
    touch('versions', 'parent_id=?', trackId);
    touch('comments', 'parent_id=?', trackId);
    for (const vid of versionIds) { touch('stems', 'parent_id=?', vid); touch('stemJobs', 'parent_id=?', vid); }
    db.run("UPDATE blob_refs SET project_id=? WHERE (tbl='versions' AND record_id IN (SELECT id FROM records WHERE tbl='versions' AND parent_id=?)) OR (tbl='tracks.artwork' AND record_id=?)", projectId, trackId, trackId);
    db.run("UPDATE blob_refs SET project_id=? WHERE tbl='stems' AND record_id IN (SELECT id FROM records WHERE tbl='stems' AND project_id=?)", projectId, projectId);
  }

  function projectAudience(projectId: string): string[] {
    const p = db.getRecord('projects', projectId);
    if (!p) return [];
    const ids = new Set([p.ownerId]);
    for (const m of db.listRecords('members', "project_id=? AND deleted_at IS NULL AND json_extract(data,'$.status')='active'", projectId)) if (m.userId) ids.add(m.userId);
    return [...ids];
  }

  function notifyComment(user: User, c: Record<string, unknown>) {
    const t = db.getRecord('tracks', c.trackId as string);
    if (!t) return;
    for (const uid of projectAudience(t.projectId)) {
      if (uid === user.id) continue;
      ctx.notify(uid, 'comment', { title: `${user.name} left a note on “${t.title}”`, body: String(c.body).slice(0, 140), href: `/track/${t.id}?note=${c.id}`, data: { trackId: t.id, commentId: c.id } });
    }
  }

  function notifyVersion(user: User, v: Record<string, unknown>) {
    const t = db.getRecord('tracks', v.trackId as string);
    if (!t) return;
    for (const uid of projectAudience(t.projectId)) {
      if (uid === user.id) continue;
      ctx.notify(uid, 'version_added', { title: `${user.name} added ${v.label} of “${t.title}”`, href: `/track/${t.id}`, data: { trackId: t.id, versionId: v.id }, dedupe: `version:${t.id}`, windowMs: 10 * 60_000 });
    }
  }

  app.post('/api/sync/push', async (req): Promise<SyncPushResult> => {
    const user = requireUser(req);
    const ops = ((req.body ?? {}) as { ops?: SyncOp[] }).ops;
    if (!Array.isArray(ops)) throw bad('ops must be an array');
    if (ops.length > 500) throw bad('Send at most 500 operations per request.');
    const applied: string[] = [];
    const rejected: { opId: string; reason: string }[] = [];
    const touched = new Map<string, { projectId: string | null; ownerId: string }>();
    for (const op of ops) {
      const opId = String(op.opId ?? '');
      if (!opId) { rejected.push({ opId, reason: 'missing opId' }); continue; }
      if (db.get('SELECT 1 FROM ops WHERE op_id=?', opId)) { applied.push(opId); continue; }
      try {
        db.tx(() => {
          const s = applyOp(user, op);
          touched.set(`${s.projectId}:${s.ownerId}`, s);
          db.run('INSERT INTO ops (op_id,user_id,at) VALUES (?,?,?)', opId, user.id, Date.now());
        });
        applied.push(opId);
      } catch (e) {
        if (e instanceof HttpError) rejected.push({ opId, reason: `${e.code}: ${e.message}` });
        else throw e;
      }
    }
    for (const s of touched.values()) ctx.emitProject(s.projectId, s.ownerId);
    if (Math.random() < 0.01) db.run('DELETE FROM ops WHERE at < ?', Date.now() - 30 * 86400_000);
    return { applied, rejected, rev: db.currentRev() };
  });

  function visibleWhere(userId: string): { sql: string; params: unknown[] } {
    const pids = access.projectIds(userId);
    const ph = pids.map(() => '?').join(',');
    return {
      sql: `(owner_id = ? ${pids.length ? `OR project_id IN (${ph})` : ''} OR (tbl='members' AND json_extract(data,'$.userId') = ?))`,
      params: [userId, ...pids, userId],
    };
  }

  app.get('/api/sync/pull', async (req): Promise<SyncPullResult> => {
    const user = requireUser(req);
    const q = req.query as { since?: string; limit?: string };
    const since = Number(q.since ?? 0) || 0;
    const limit = Math.min(5000, Math.max(50, Number(q.limit ?? 2000)));
    const w = visibleWhere(user.id);
    const rows = db.sql.prepare(`SELECT tbl, data, rev FROM records WHERE rev > ? AND ${w.sql} ORDER BY rev LIMIT ?`)
      .all(since, ...(w.params as string[]), limit + 1) as { tbl: SyncTable; data: string; rev: number }[];
    const more = rows.length > limit;
    const page = rows.slice(0, limit);
    const changes: SyncPullResult['changes'] = {};
    for (const r of page) {
      const rec = JSON.parse(r.data);
      rec.rev = r.rev;
      (changes[r.tbl] ??= [] as never[]).push(rec as never);
    }
    const rev = page.length ? page[page.length - 1].rev : Math.max(since, more ? since : db.currentRev());
    return { rev, more, changes, users: since === 0 || page.length ? relatedUsers(user.id) : [] };
  });

  /** All ids currently visible, so clients can prune records they lost access to. */
  app.get('/api/sync/ids', async (req) => {
    const user = requireUser(req);
    const w = visibleWhere(user.id);
    const rows = db.sql.prepare(`SELECT tbl, id FROM records WHERE purged=0 AND ${w.sql}`).all(...(w.params as string[])) as { tbl: string; id: string }[];
    const out: Record<string, string[]> = {};
    for (const r of rows) (out[r.tbl] ??= []).push(r.id);
    return { rev: db.currentRev(), ids: out };
  });

  function relatedUsers(userId: string): PublicUser[] {
    const pids = access.projectIds(userId);
    const ids = new Set<string>([userId]);
    for (const pid of pids) {
      const p = db.getRecord('projects', pid);
      if (p) ids.add(p.ownerId);
      for (const m of db.listRecords('members', 'project_id=?', pid)) if (m.userId) ids.add(m.userId);
      for (const c of db.listRecords('comments', 'project_id=?', pid)) if (c.authorId) ids.add(c.authorId);
    }
    const list = [...ids];
    const rows = db.sql.prepare(`SELECT id, name, avatar_blob_id FROM users WHERE id IN (${list.map(() => '?').join(',')})`).all(...list) as { id: string; name: string; avatar_blob_id: string | null }[];
    return rows.map((r) => ({ id: r.id, name: r.name, avatarBlobId: r.avatar_blob_id }));
  }
}
