// Cover art embedded in uploaded audio (MP3 ID3 APIC, FLAC PICTURE, MP4 covr,
// AIFF/WAV ID3). Extracted once per audio blob into a standalone image blob (not
// a child, so purging a version never removes a cover a track still uses); a track with
// no artwork of its own takes it from its first version that has some.
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { extOf, uuid, type Track } from '@aidenlive/scape-core';
import type { Ctx } from './context.ts';
import type { BlobRow } from './storage.ts';

/** Extract (once) and return the image blob id for an audio blob's embedded art. */
export async function embeddedArtwork(ctx: Ctx, row: BlobRow, audioFile?: string): Promise<string | null> {
  if (row.kind !== 'audio') return null;
  const cur = ctx.storage.get(row.id);
  if (!cur) return null;
  if (cur.art_checked) return cur.artwork_blob_id ?? null;
  if (!ctx.media.available) return null;
  const tmp = audioFile ?? (await ctx.storage.toTempFile(cur, '.' + (extOf(cur.filename) || 'bin')));
  const out = join(ctx.cfg.tmpDir, `${cur.id}-art.jpg`);
  let artId: string | null = null;
  try {
    if (await ctx.media.artwork(tmp, out)) {
      const name = cur.filename.replace(/\.[^.]+$/, '') + '.jpg';
      const img = await ctx.storage.putFile({ id: uuid(), ownerId: cur.owner_id, kind: 'image', filename: name, mime: 'image/jpeg' }, out);
      artId = img.id;
    }
  } finally {
    await rm(out, { force: true });
    if (!audioFile) await rm(tmp, { force: true });
  }
  ctx.db.run('UPDATE blobs SET artwork_blob_id=?, art_checked=1 WHERE id=?', artId, cur.id);
  return artId;
}

/**
 * Give a track without artwork the embedded art of one of its versions.
 * Returns the project to notify, or undefined when nothing changed.
 */
export function applyTrackArtwork(ctx: Ctx, trackId: string, artId: string | null): { projectId: string; ownerId: string } | undefined {
  if (!artId) return undefined;
  const t = ctx.db.getRecord('tracks', trackId) as Track | undefined;
  if (!t || t.artworkBlobId || t.deletedAt) return undefined;
  // updatedAt moves by one only, so a client edit made meanwhile still wins.
  ctx.db.putRecord('tracks', { ...t, artworkBlobId: artId, updatedAt: t.updatedAt + 1 }, { ownerId: t.ownerId, projectId: t.projectId, parentId: t.projectId });
  ctx.db.run("DELETE FROM blob_refs WHERE tbl='tracks.artwork' AND record_id=?", t.id);
  ctx.db.run('INSERT OR IGNORE INTO blob_refs (blob_id,tbl,record_id,project_id,owner_id) VALUES (?,?,?,?,?)', artId, 'tracks.artwork', t.id, t.projectId, t.ownerId);
  return { projectId: t.projectId, ownerId: t.ownerId };
}

/**
 * Once at start-up, in the background: look inside audio uploaded before
 * embedded art was read, and give artless tracks their files' covers.
 */
export async function backfillArtwork(ctx: Ctx, log: { warn: (o: object, m: string) => void }) {
  if (!ctx.media.available) return;
  const rows = ctx.db.all<BlobRow>("SELECT * FROM blobs WHERE kind='audio' AND status='ready' AND art_checked=0 ORDER BY created_at");
  for (const row of rows) {
    try {
      const art = await embeddedArtwork(ctx, row);
      if (!art) continue;
      const versions = ctx.db.all<{ data: string }>("SELECT data FROM records WHERE tbl='versions' AND json_extract(data,'$.blobId')=? AND deleted_at IS NULL", row.id);
      for (const v of versions) {
        const trackId = (JSON.parse(v.data) as { trackId: string }).trackId;
        const changed = ctx.db.tx(() => applyTrackArtwork(ctx, trackId, art));
        if (changed) ctx.emitProject(changed.projectId, changed.ownerId);
      }
    } catch (e) {
      log.warn({ err: e, blobId: row.id }, 'embedded artwork: skipped a file');
      ctx.db.run('UPDATE blobs SET art_checked=1 WHERE id=?', row.id);
    }
  }
}
