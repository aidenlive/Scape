import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  can, extOf, uuid, type ShareLink, type ShareCreateRequest, type ShareUpdateRequest, type ShareView, type PublicTrack,
  type Track, type Version, type Comment,
} from '@aidenlive/scape-core';
import type { Ctx } from '../context.ts';
import { hashPassword, randomToken, readToken, signToken, verifyPassword } from '../crypto.ts';
import { HttpError, bad, forbidden, notFound, rateLimit, requireUser, str } from '../http.ts';
import { quality, serve, streamUrl } from './blobs.ts';
import { recordPlay } from './analytics.ts';

export function shareRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, access, storage } = ctx;
  const scope = (l: ShareLink) => ({ ownerId: l.ownerId, projectId: null, parentId: l.targetId });

  function targetInfo(userId: string, type: string, id: string): { title: string; ok: boolean } {
    if (type === 'project') {
      const p = db.getRecord('projects', id);
      return { title: p?.title ?? '', ok: !!p && !p.deletedAt && can(access.projectRole(userId, id), 'share') };
    }
    if (type === 'track') {
      const t = db.getRecord('tracks', id);
      return { title: t?.title ?? '', ok: !!t && !t.deletedAt && can(access.projectRole(userId, t.projectId), 'share') };
    }
    if (type === 'collection') {
      const c = db.getRecord('collections', id);
      return { title: c?.title ?? '', ok: !!c && !c.deletedAt && c.ownerId === userId };
    }
    return { title: '', ok: false };
  }

  // ------------------------------------------------------------ owner side
  app.post('/api/shares', async (req) => {
    const user = requireUser(req);
    const b = (req.body ?? {}) as ShareCreateRequest;
    if (!['project', 'track', 'collection'].includes(b.targetType)) throw bad('Unknown share target.');
    const t = targetInfo(user.id, b.targetType, str(b.targetId, 'targetId'));
    if (!t.ok) throw forbidden('You cannot share this.');
    const now = Date.now();
    const s = ctx.settingsFor(user.id).sharing;
    const link: ShareLink = {
      id: uuid(), ownerId: user.id, token: randomToken(12), targetType: b.targetType, targetId: b.targetId,
      title: (b.title ?? t.title).slice(0, 200),
      allowDownload: b.allowDownload ?? s.defaultAllowDownload,
      allowComments: b.allowComments ?? s.defaultAllowComments,
      showVersions: b.showVersions ?? s.defaultShowVersions,
      showNotes: b.showNotes ?? false,
      requireName: b.requireName ?? s.defaultRequireName,
      hasPassword: !!b.password,
      expiresAt: b.expiresAt !== undefined ? b.expiresAt : s.defaultExpiryDays ? now + s.defaultExpiryDays * 86400_000 : null,
      maxPlays: b.maxPlays ?? null, playCount: 0, revoked: false,
      createdAt: now, updatedAt: now, deletedAt: null, rev: 0,
    };
    const hash = b.password ? await hashPassword(String(b.password)) : null;
    const saved = db.tx(() => {
      db.run('INSERT INTO share_secrets (link_id, password_hash) VALUES (?,?)', link.id, hash);
      return db.putRecord('shareLinks', link, scope(link));
    });
    ctx.emit(user.id, { type: 'sync' });
    return { link: saved };
  });

  app.patch('/api/shares/:id', async (req) => {
    const user = requireUser(req);
    const l = db.getRecord('shareLinks', (req.params as { id: string }).id);
    if (!l || l.ownerId !== user.id) throw notFound();
    const b = (req.body ?? {}) as ShareUpdateRequest;
    const next: ShareLink = { ...l, updatedAt: Date.now() };
    for (const k of ['allowDownload', 'allowComments', 'showVersions', 'showNotes', 'requireName', 'revoked'] as const) if (typeof b[k] === 'boolean') next[k] = b[k]!;
    if (typeof b.title === 'string') next.title = b.title.slice(0, 200);
    if (b.expiresAt !== undefined) next.expiresAt = b.expiresAt === null ? null : Number(b.expiresAt);
    if (b.maxPlays !== undefined) next.maxPlays = b.maxPlays === null ? null : Math.max(1, Number(b.maxPlays));
    if (b.password !== undefined) {
      const hash = b.password ? await hashPassword(String(b.password)) : null;
      db.run('INSERT INTO share_secrets (link_id,password_hash) VALUES (?,?) ON CONFLICT(link_id) DO UPDATE SET password_hash=excluded.password_hash', l.id, hash);
      next.hasPassword = !!hash;
    }
    const saved = db.tx(() => db.putRecord('shareLinks', next, scope(next)));
    ctx.emit(user.id, { type: 'sync' });
    return { link: saved };
  });

  app.delete('/api/shares/:id', async (req) => {
    const user = requireUser(req);
    const l = db.getRecord('shareLinks', (req.params as { id: string }).id);
    if (!l || l.ownerId !== user.id) throw notFound();
    db.tx(() => {
      db.purgeRecord('shareLinks', l.id);
      db.run('DELETE FROM share_secrets WHERE link_id=?', l.id);
    });
    ctx.emit(user.id, { type: 'sync' });
    return { ok: true };
  });

  // ---------------------------------------------------------- public side
  function linkByToken(token: string): ShareLink {
    const l = db.listRecords('shareLinks', "json_extract(data,'$.token')=? AND deleted_at IS NULL", token)[0];
    if (!l) throw notFound('This link does not exist.');
    if (l.revoked) throw new HttpError(410, 'revoked', 'This link has been turned off by its owner.');
    if (l.expiresAt && l.expiresAt < Date.now()) throw new HttpError(410, 'expired', 'This link has expired.');
    return l;
  }

  function sessionOk(req: FastifyRequest, l: ShareLink): boolean {
    if (!l.hasPassword) return true;
    const ss = (req.headers['x-share-session'] as string | undefined) ?? (req.query as { ss?: string }).ss;
    const tok = readToken<{ l: string }>(ss);
    return !!tok && tok.l === l.id;
  }

  function requireLink(req: FastifyRequest): ShareLink {
    const l = linkByToken((req.params as { token: string }).token);
    if (!sessionOk(req, l)) throw new HttpError(401, 'locked', 'This link is password protected.');
    return l;
  }

  /** Resolve the tracks (and chosen versions) a link exposes. */
  function content(l: ShareLink): { tracks: { track: Track; versions: Version[] }[]; meta: { title: string; artist: string; description: string; artworkBlobId: string | null; color: string } } {
    let tracks: { track: Track; pin: string | null }[] = [];
    let meta = { title: l.title, artist: '', description: '', artworkBlobId: null as string | null, color: 'cover-1' };
    if (l.targetType === 'project') {
      const p = db.getRecord('projects', l.targetId);
      if (!p || p.deletedAt) throw notFound('This project is no longer available.');
      meta = { title: l.title || p.title, artist: p.artist, description: p.description, artworkBlobId: p.artworkBlobId, color: p.color };
      tracks = db.listRecords('tracks', 'project_id=? AND deleted_at IS NULL', p.id).sort((a, b) => a.position - b.position).map((t) => ({ track: t, pin: null }));
    } else if (l.targetType === 'track') {
      const t = db.getRecord('tracks', l.targetId);
      if (!t || t.deletedAt) throw notFound('This track is no longer available.');
      const p = db.getRecord('projects', t.projectId);
      meta = { title: l.title || t.title, artist: p?.artist ?? '', description: '', artworkBlobId: t.artworkBlobId ?? p?.artworkBlobId ?? null, color: p?.color ?? meta.color };
      tracks = [{ track: t, pin: null }];
    } else {
      const c = db.getRecord('collections', l.targetId);
      if (!c || c.deletedAt) throw notFound('This collection is no longer available.');
      meta = { title: l.title || c.title, artist: '', description: c.description, artworkBlobId: c.artworkBlobId, color: c.color };
      const items = db.listRecords('collectionItems', 'parent_id=? AND deleted_at IS NULL', c.id).sort((a, b) => a.position - b.position);
      for (const it of items) {
        const t = db.getRecord('tracks', it.trackId);
        // Collections may only expose tracks the link owner can still access.
        if (t && !t.deletedAt && access.projectRole(l.ownerId, t.projectId)) tracks.push({ track: t, pin: it.versionId });
      }
    }
    return {
      meta,
      tracks: tracks.map(({ track, pin }) => {
        const all = db.listRecords('versions', 'parent_id=? AND deleted_at IS NULL', track.id).filter((v) => v.blobId).sort((a, b) => a.createdAt - b.createdAt);
        const chosen = pin ?? track.currentVersionId ?? all[all.length - 1]?.id;
        const versions = l.showVersions ? all : all.filter((v) => v.id === chosen);
        return { track, versions: versions.length ? versions : all.slice(-1) };
      }).filter((x) => x.versions.length),
    };
  }

  function allowedBlob(l: ShareLink, blobId: string): boolean {
    const c = content(l);
    if (c.meta.artworkBlobId === blobId) return true;
    return c.tracks.some(({ track, versions }) => track.artworkBlobId === blobId || versions.some((v) => v.blobId === blobId));
  }

  function findVersion(l: ShareLink, versionId: string): { track: Track; version: Version } {
    for (const { track, versions } of content(l).tracks) {
      const v = versions.find((x) => x.id === versionId);
      if (v) return { track, version: v };
    }
    throw notFound('This version is not part of the link.');
  }

  app.get('/api/s/:token', async (req, reply) => {
    rateLimit(req, 'share-view', 300, 60_000);
    const l = linkByToken((req.params as { token: string }).token);
    const owner = db.get<{ id: string; name: string; avatar_blob_id: string | null }>('SELECT id, name, avatar_blob_id FROM users WHERE id=?', l.ownerId)!;
    const pubOwner = { id: owner.id, name: owner.name, avatarBlobId: null };
    if (!sessionOk(req, l)) return reply.code(401).send({ locked: true, title: l.title, owner: pubOwner });
    const c = content(l);
    const trackIds = new Set(c.tracks.map((t) => t.track.id));
    let comments: Comment[] = [];
    if (l.showNotes || l.allowComments) {
      comments = [...trackIds].flatMap((tid) => db.listRecords('comments', 'parent_id=? AND deleted_at IS NULL', tid))
        .filter((cm) => l.showNotes || cm.shareLinkId === l.id)
        .sort((a, b) => a.createdAt - b.createdAt);
    }
    const tracks: PublicTrack[] = c.tracks.map(({ track, versions }) => ({
      id: track.id, title: track.title, bpm: track.bpm, musicalKey: track.musicalKey, artworkBlobId: track.artworkBlobId,
      currentVersionId: track.currentVersionId,
      versions: versions.map((v) => ({ id: v.id, label: v.label, duration: v.audio.duration, peaks: v.peaks, audio: v.audio, createdAt: v.createdAt, trimStart: v.trimStart, trimEnd: v.trimEnd, filename: l.allowDownload ? v.filename : '', size: v.size })),
    }));
    const view: ShareView = {
      link: { title: l.title, targetType: l.targetType, allowDownload: l.allowDownload, allowComments: l.allowComments, showVersions: l.showVersions, showNotes: l.showNotes, requireName: l.requireName, expiresAt: l.expiresAt },
      owner: pubOwner, title: c.meta.title, artist: c.meta.artist, description: c.meta.description, artworkBlobId: c.meta.artworkBlobId, color: c.meta.color,
      tracks, comments,
    };
    reply.header('cache-control', 'no-store');
    reply.header('x-robots-tag', 'noindex, nofollow');
    return view;
  });

  app.post('/api/s/:token/unlock', async (req) => {
    rateLimit(req, 'share-unlock', 10, 10 * 60_000);
    const l = linkByToken((req.params as { token: string }).token);
    const secret = db.get<{ password_hash: string | null }>('SELECT password_hash FROM share_secrets WHERE link_id=?', l.id);
    const ok = secret?.password_hash ? await verifyPassword(String((req.body as { password?: string })?.password ?? ''), secret.password_hash) : true;
    if (!ok) throw new HttpError(401, 'wrong_password', 'That password is not right.');
    return { session: signToken({ l: l.id, exp: Date.now() + 12 * 3600_000 }) };
  });

  app.post('/api/s/:token/open', async (req) => {
    const l = requireLink(req);
    const b = (req.body ?? {}) as { listenerKey?: string; name?: string };
    const key = String(b.listenerKey ?? req.ip).slice(0, 80);
    const name = b.name ? String(b.name).slice(0, 80) : null;
    db.run('INSERT INTO share_opens (id, link_id, owner_id, listener_key, listener_name, at) VALUES (?,?,?,?,?,?)', uuid(), l.id, l.ownerId, key, name, Date.now());
    ctx.notify(l.ownerId, 'share_opened', {
      title: `${name ?? 'Someone'} opened “${l.title}”`, href: `/shares/${l.id}`, data: { linkId: l.id }, dedupe: `open:${l.id}:${key}`, windowMs: 6 * 3600_000,
    });
    return { ok: true };
  });

  app.post('/api/s/:token/stream', async (req) => {
    const l = requireLink(req);
    if (l.maxPlays && l.playCount >= l.maxPlays) throw new HttpError(410, 'play_limit', 'This link has reached its play limit.');
    const b = (req.body ?? {}) as { versionId?: string; quality?: string };
    const { version } = findVersion(l, str(b.versionId, 'versionId'));
    const row = storage.get(version.blobId!);
    if (!row) throw notFound();
    return streamUrl(ctx, row, quality(b.quality) === 'original' ? 'lossless' : quality(b.quality), `l:${l.id}`);
  });

  app.post('/api/s/:token/download', async (req) => {
    const l = requireLink(req);
    if (!l.allowDownload) throw forbidden('Downloads are turned off for this link.');
    const b = (req.body ?? {}) as { versionId?: string; listenerKey?: string };
    const { track, version } = findVersion(l, str(b.versionId, 'versionId'));
    const row = storage.get(version.blobId!);
    if (!row) throw notFound();
    const name = `${track.title} (${version.label}).${extOf(version.filename) || 'audio'}`;
    const key = String(b.listenerKey ?? req.ip).slice(0, 80);
    db.run('INSERT INTO downloads (id,version_id,track_id,owner_id,share_link_id,listener_key,at) VALUES (?,?,?,?,?,?,?)', uuid(), version.id, track.id, l.ownerId, l.id, key, Date.now());
    ctx.notify(l.ownerId, 'download', { title: `“${track.title}” was downloaded`, body: `via ${l.title}`, href: `/shares/${l.id}`, dedupe: `dl:${version.id}:${key}`, windowMs: 3600_000 });
    const t = signToken({ b: row.id, exp: Date.now() + 10 * 60_000, d: name });
    return { url: `/api/stream/${row.id}?t=${t}`, filename: name };
  });

  app.get('/api/s/:token/image/:blobId', async (req, reply) => {
    const l = requireLink(req);
    const blobId = (req.params as { blobId: string }).blobId;
    if (!allowedBlob(l, blobId)) throw forbidden();
    const row = storage.get(blobId);
    if (!row || row.kind !== 'image') throw notFound();
    reply.header('cache-control', 'private, max-age=3600');
    return serve(req, reply, row);
  });

  app.post('/api/s/:token/comments', async (req) => {
    rateLimit(req, 'share-comment', 30, 10 * 60_000);
    const l = requireLink(req);
    if (!l.allowComments) throw forbidden('Notes are turned off for this link.');
    const b = (req.body ?? {}) as { name?: string; body?: string; at?: number | null; atEnd?: number | null; trackId?: string; versionId?: string | null };
    const name = str(b.name, 'name', { min: 1, max: 80 });
    const body = str(b.body, 'body', { min: 1, max: 4000 });
    const c = content(l).tracks.find((t) => t.track.id === b.trackId);
    if (!c) throw notFound('Unknown track.');
    const at = typeof b.at === 'number' && Number.isFinite(b.at) ? Math.max(0, b.at) : null;
    const now = Date.now();
    const comment: Comment = {
      id: uuid(), trackId: c.track.id, versionId: c.versions.some((v) => v.id === b.versionId) ? b.versionId! : null, authorId: null, authorName: name,
      body, at, atEnd: typeof b.atEnd === 'number' ? b.atEnd : null, resolved: false, shareLinkId: l.id, createdAt: now, updatedAt: now, deletedAt: null, rev: 0,
    };
    const project = db.getRecord('projects', c.track.projectId)!;
    const saved = db.tx(() => db.putRecord('comments', comment, { ownerId: project.ownerId, projectId: project.id, parentId: c.track.id }));
    ctx.notify(l.ownerId, 'comment', { title: `${name} left a note on “${c.track.title}”`, body: body.slice(0, 140), href: `/track/${c.track.id}?note=${comment.id}`, data: { trackId: c.track.id, commentId: comment.id, linkId: l.id } });
    ctx.emitProject(project.id, project.ownerId);
    return { comment: saved };
  });

  app.post('/api/s/:token/plays', async (req) => {
    rateLimit(req, 'share-plays', 240, 60_000);
    const l = requireLink(req);
    const b = (req.body ?? {}) as { id?: string; versionId?: string; seconds?: number; completed?: boolean; listenerKey?: string; name?: string };
    const { track, version } = findVersion(l, str(b.versionId, 'versionId'));
    recordPlay(ctx, {
      id: str(b.id, 'id'), track, version, seconds: Number(b.seconds) || 0, completed: !!b.completed,
      listenerKey: `l:${String(b.listenerKey ?? req.ip).slice(0, 64)}`, listenerName: b.name ? String(b.name).slice(0, 80) : null,
      userId: null, shareLinkId: l.id, client: 'share',
    });
    return { ok: true };
  });
}
