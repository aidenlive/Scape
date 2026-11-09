import type { FastifyInstance } from 'fastify';
import { can, type SyncTable } from '@aidenlive/scape-core';
import type { Ctx } from '../context.ts';
import { bad, forbidden, notFound, requireUser } from '../http.ts';

/**
 * Trash: soft-deleted records live until the owner empties the trash or the
 * retention window passes. Purging cascades to children and frees blobs that
 * are no longer referenced anywhere.
 */
export async function purgeRecordTree(ctx: Ctx, table: SyncTable, id: string): Promise<void> {
  const { db } = ctx;
  const blobs = new Set<string>();
  const kill = (tbl: SyncTable, rid: string) => {
    const rec = db.getRecord(tbl, rid) as Record<string, unknown> | undefined;
    if (!rec) return;
    for (const f of ['blobId', 'artworkBlobId']) if (rec[f]) blobs.add(rec[f] as string);
    if (tbl === 'projects') {
      for (const t of db.listRecords('tracks', 'parent_id=?', rid)) kill('tracks', t.id);
      for (const m of db.listRecords('members', 'parent_id=?', rid)) db.purgeRecord('members', m.id);
      for (const l of db.listRecords('shareLinks', 'parent_id=?', rid)) db.purgeRecord('shareLinks', l.id);
    }
    if (tbl === 'tracks') {
      for (const v of db.listRecords('versions', 'parent_id=?', rid)) kill('versions', v.id);
      for (const c of db.listRecords('comments', 'parent_id=?', rid)) db.purgeRecord('comments', c.id);
      for (const ci of db.listRecords('collectionItems', "json_extract(data,'$.trackId')=?", rid)) db.purgeRecord('collectionItems', ci.id);
      for (const l of db.listRecords('shareLinks', 'parent_id=?', rid)) db.purgeRecord('shareLinks', l.id);
    }
    if (tbl === 'versions') {
      for (const s of db.listRecords('stems', 'parent_id=?', rid)) { blobs.add(s.blobId); db.purgeRecord('stems', s.id); }
      for (const j of db.listRecords('stemJobs', 'parent_id=?', rid)) db.purgeRecord('stemJobs', j.id);
    }
    if (tbl === 'folders') {
      for (const f of db.listRecords('folders', 'parent_id=?', rid)) kill('folders', f.id);
      // Projects inside a purged folder move to the root instead of vanishing.
      for (const p of db.listRecords('projects', 'parent_id=?', rid)) {
        db.putRecord('projects', { ...p, folderId: null, updatedAt: Date.now() }, { ownerId: p.ownerId, projectId: p.id, parentId: null });
      }
    }
    if (tbl === 'collections') {
      for (const ci of db.listRecords('collectionItems', 'parent_id=?', rid)) db.purgeRecord('collectionItems', ci.id);
      for (const l of db.listRecords('shareLinks', 'parent_id=?', rid)) db.purgeRecord('shareLinks', l.id);
    }
    db.purgeRecord(tbl, rid);
  };
  db.tx(() => kill(table, id));
  for (const b of blobs) {
    const stillUsed = db.get('SELECT 1 FROM blob_refs WHERE blob_id=? LIMIT 1', b);
    const avatar = db.get('SELECT 1 FROM users WHERE avatar_blob_id=?', b);
    if (!stillUsed && !avatar) await ctx.storage.remove(b);
  }
}

const TRASHABLE: SyncTable[] = ['folders', 'projects', 'tracks', 'versions', 'collections'];

export function libraryRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, access } = ctx;

  app.post('/api/trash/purge', async (req) => {
    const user = requireUser(req);
    const b = (req.body ?? {}) as { table?: SyncTable; id?: string };
    if (!b.table || !TRASHABLE.includes(b.table) || !b.id) throw bad('table and id are required');
    const rec = db.getRecord(b.table, b.id) as Record<string, unknown> | undefined;
    if (!rec) throw notFound();
    if (!rec.deletedAt) throw bad('Move this to the trash first.');
    const owner = rec.ownerId === user.id || (b.table === 'tracks' || b.table === 'versions'
      ? can(b.table === 'tracks' ? access.trackRole(user.id, b.id) : access.versionRole(user.id, b.id), 'delete')
      : false);
    if (!owner) throw forbidden();
    await purgeRecordTree(ctx, b.table, b.id);
    ctx.emitProject(null, user.id);
    return { ok: true };
  });

  app.post('/api/trash/empty', async (req) => {
    const user = requireUser(req);
    let n = 0;
    for (const tbl of TRASHABLE) {
      for (const r of db.all<{ id: string }>('SELECT id FROM records WHERE tbl=? AND owner_id=? AND deleted_at IS NOT NULL AND purged=0', tbl, user.id)) {
        await purgeRecordTree(ctx, tbl, r.id);
        n++;
      }
    }
    ctx.emitProject(null, user.id);
    return { purged: n };
  });
}

/** Periodic maintenance: retention-based trash purge, temp/upload cleanup. */
export function startMaintenance(ctx: Ctx) {
  const tick = async () => {
    try {
      const users = ctx.db.all<{ id: string }>('SELECT id FROM users');
      for (const u of users) {
        const days = ctx.settingsFor(u.id).library.trashRetentionDays;
        if (!days || days <= 0) continue;
        const cutoff = Date.now() - days * 86400_000;
        for (const tbl of TRASHABLE) {
          for (const r of ctx.db.all<{ id: string }>('SELECT id FROM records WHERE tbl=? AND owner_id=? AND deleted_at IS NOT NULL AND deleted_at < ? AND purged=0', tbl, u.id, cutoff)) {
            await purgeRecordTree(ctx, tbl, r.id);
          }
        }
      }
      // Abandoned uploads (older than 3 days).
      for (const up of ctx.db.all<{ id: string; blob_id: string }>('SELECT id, blob_id FROM uploads WHERE created_at < ?', Date.now() - 3 * 86400_000)) {
        await ctx.storage.remove(up.blob_id);
        ctx.db.run('DELETE FROM uploads WHERE id=?', up.id);
      }
      ctx.db.run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
      ctx.db.run('DELETE FROM notifications WHERE created_at < ? AND read_at IS NOT NULL', Date.now() - 90 * 86400_000);
    } catch (e) {
      console.error('[maintenance]', e);
    }
  };
  const t = setInterval(tick, 6 * 3600_000);
  t.unref();
  setTimeout(tick, 30_000).unref();
}
