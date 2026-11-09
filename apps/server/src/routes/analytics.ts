import type { FastifyInstance } from 'fastify';
import { can, type AnalyticsSummary, type Track, type Version } from '@aidenlive/scape-core';
import type { Ctx } from '../context.ts';
import { bad, forbidden, requireUser, str } from '../http.ts';

export interface PlayInput {
  id: string;
  track: Track;
  version: Version;
  seconds: number;
  completed: boolean;
  listenerKey: string;
  listenerName: string | null;
  userId: string | null;
  shareLinkId: string | null;
  client: string;
}

/** A play counts once a listener has heard 5 seconds (or the whole of a shorter clip). */
const COUNT_AFTER = 5;

export function recordPlay(ctx: Ctx, p: PlayInput) {
  const { db } = ctx;
  if (!/^[0-9a-f-]{36}$/i.test(p.id)) throw bad('play id must be a UUID');
  const project = db.getRecord('projects', p.track.projectId);
  const ownerId = project?.ownerId ?? p.track.ownerId;
  const now = Date.now();
  const duration = p.version.audio.duration || 0;
  const seconds = Math.max(0, Math.min(Number(p.seconds) || 0, duration ? duration * 4 : 86400));
  const existing = db.get<{ seconds: number; counted: number; version_id: string }>('SELECT seconds, counted, version_id FROM plays WHERE id=?', p.id);
  if (existing && existing.version_id !== p.version.id) throw bad('play id reused');
  const shouldCount = p.completed || seconds >= Math.min(COUNT_AFTER, (duration || COUNT_AFTER) * 0.9);
  db.tx(() => {
    if (!existing) {
      db.run(
        `INSERT INTO plays (id,version_id,track_id,project_id,owner_id,share_link_id,listener_key,listener_name,user_id,seconds,duration,completed,counted,client,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0,?,?,?)`,
        p.id, p.version.id, p.track.id, p.track.projectId, ownerId, p.shareLinkId, p.listenerKey.slice(0, 80), p.listenerName?.slice(0, 80) ?? null, p.userId,
        seconds, duration, p.completed ? 1 : 0, p.client.slice(0, 80), now, now,
      );
    } else {
      db.run('UPDATE plays SET seconds=MAX(seconds,?), completed=MAX(completed,?), updated_at=? WHERE id=?', seconds, p.completed ? 1 : 0, now, p.id);
    }
    const counted = existing?.counted ?? 0;
    if (shouldCount && !counted) {
      db.run('UPDATE plays SET counted=1 WHERE id=?', p.id);
      if (p.shareLinkId) {
        const l = db.getRecord('shareLinks', p.shareLinkId);
        if (l) db.putRecord('shareLinks', { ...l, playCount: l.playCount + 1, updatedAt: now }, { ownerId: l.ownerId, projectId: null, parentId: l.targetId });
      }
      if (p.userId !== ownerId) {
        const who = p.listenerName ?? (p.userId ? db.get<{ name: string }>('SELECT name FROM users WHERE id=?', p.userId)?.name : null) ?? 'Someone';
        ctx.notify(ownerId, 'play', {
          title: `${who} is listening to “${p.track.title}”`,
          body: p.shareLinkId ? 'via a share link' : '',
          href: `/track/${p.track.id}?tab=activity`,
          data: { trackId: p.track.id, versionId: p.version.id },
          dedupe: `play:${p.track.id}:${p.listenerKey}`,
          windowMs: 3 * 3600_000,
        });
      }
    }
  });
}

export function analyticsRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, access } = ctx;

  app.post('/api/plays', async (req) => {
    const user = requireUser(req);
    const b = (req.body ?? {}) as { id?: string; versionId?: string; seconds?: number; completed?: boolean };
    const version = db.getRecord('versions', str(b.versionId, 'versionId'));
    if (!version || !access.versionRole(user.id, version.id)) throw forbidden();
    const track = db.getRecord('tracks', version.trackId)!;
    recordPlay(ctx, {
      id: str(b.id, 'id'), track, version, seconds: Number(b.seconds) || 0, completed: !!b.completed,
      listenerKey: `u:${user.id}`, listenerName: null, userId: user.id, shareLinkId: null, client: String(req.headers['x-scape-client'] ?? 'web'),
    });
    return { ok: true };
  });

  app.get('/api/analytics', async (req): Promise<AnalyticsSummary> => {
    const user = requireUser(req);
    const q = req.query as { projectId?: string; trackId?: string; linkId?: string; days?: string; includeOwn?: string };
    const days = Math.min(365, Math.max(1, Number(q.days ?? 30)));
    const since = Date.now() - days * 86400_000;
    const where: string[] = ['p.created_at >= ?', 'p.counted = 1'];
    const params: unknown[] = [since];
    if (q.trackId) {
      const t = db.getRecord('tracks', q.trackId);
      if (!t || !can(access.projectRole(user.id, t.projectId), 'edit')) throw forbidden();
      where.push('p.track_id = ?'); params.push(q.trackId);
    } else if (q.projectId) {
      if (!can(access.projectRole(user.id, q.projectId), 'edit')) throw forbidden();
      where.push('p.project_id = ?'); params.push(q.projectId);
    } else {
      where.push('p.owner_id = ?'); params.push(user.id);
    }
    if (q.linkId) { where.push('p.share_link_id = ?'); params.push(q.linkId); }
    if (q.includeOwn !== 'true') { where.push('(p.user_id IS NULL OR p.user_id <> ?)'); params.push(user.id); }
    const W = where.join(' AND ');
    const run = <T>(sql: string, ...extra: unknown[]) => db.sql.prepare(sql).all(...(params as never[]), ...(extra as never[])) as T[];
    const one = <T>(sql: string) => db.sql.prepare(sql).get(...(params as never[])) as T;

    const tot = one<{ plays: number; listeners: number; secs: number; completed: number; pct: number }>(
      `SELECT COUNT(*) AS plays, COUNT(DISTINCT p.listener_key) AS listeners, COALESCE(SUM(p.seconds),0) AS secs,
              COALESCE(SUM(p.completed),0) AS completed FROM plays p WHERE ${W}`,
    );
    const byDayRows = run<{ day: string; plays: number }>(
      `SELECT strftime('%Y-%m-%d', p.created_at/1000, 'unixepoch') AS day, COUNT(*) AS plays FROM plays p WHERE ${W} GROUP BY day ORDER BY day`,
    );
    const dayMap = new Map(byDayRows.map((r) => [r.day, r.plays]));
    const byDay: AnalyticsSummary['byDay'] = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10);
      byDay.push({ day: d, plays: dayMap.get(d) ?? 0 });
    }
    const byTrackRows = run<{ track_id: string; plays: number; listeners: number; pct: number }>(
      `SELECT p.track_id, COUNT(*) AS plays, COUNT(DISTINCT p.listener_key) AS listeners,
              AVG(CASE WHEN p.duration > 0 THEN MIN(1.0, p.seconds / p.duration) ELSE 0 END) AS pct
       FROM plays p WHERE ${W} GROUP BY p.track_id ORDER BY plays DESC LIMIT 50`,
    );
    const byLinkRows = run<{ share_link_id: string; plays: number; listeners: number }>(
      `SELECT p.share_link_id, COUNT(*) AS plays, COUNT(DISTINCT p.listener_key) AS listeners FROM plays p
       WHERE ${W} AND p.share_link_id IS NOT NULL GROUP BY p.share_link_id ORDER BY plays DESC LIMIT 50`,
    );
    const recentRows = run<{ track_id: string; listener_name: string | null; share_link_id: string | null; seconds: number; completed: number; created_at: number; user_id: string | null }>(
      `SELECT p.track_id, p.listener_name, p.share_link_id, p.seconds, p.completed, p.created_at, p.user_id FROM plays p WHERE ${W} ORDER BY p.created_at DESC LIMIT 40`,
    );
    const titleOf = (id: string) => db.getRecord('tracks', id)?.title ?? 'Deleted track';
    const linkTitle = (id: string | null) => (id ? db.getRecord('shareLinks', id)?.title ?? 'Deleted link' : null);
    const userName = (id: string | null) => (id ? db.get<{ name: string }>('SELECT name FROM users WHERE id=?', id)?.name ?? null : null);
    const downloads = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM downloads WHERE owner_id=? AND at>=?', user.id, since)!.n;

    return {
      totalPlays: tot.plays,
      uniqueListeners: tot.listeners,
      totalSeconds: Math.round(tot.secs),
      completionRate: tot.plays ? tot.completed / tot.plays : 0,
      downloads,
      byDay,
      byTrack: byTrackRows.map((r) => ({ trackId: r.track_id, title: titleOf(r.track_id), plays: r.plays, listeners: r.listeners, avgPercent: r.pct ?? 0 })),
      byLink: byLinkRows.map((r) => ({
        linkId: r.share_link_id, title: linkTitle(r.share_link_id) ?? '', plays: r.plays, listeners: r.listeners,
        opens: db.get<{ n: number }>('SELECT COUNT(DISTINCT listener_key) AS n FROM share_opens WHERE link_id=? AND at>=?', r.share_link_id, since)!.n,
      })),
      recent: recentRows.map((r) => ({
        trackId: r.track_id, title: titleOf(r.track_id), listenerName: r.listener_name ?? userName(r.user_id), via: linkTitle(r.share_link_id),
        seconds: Math.round(r.seconds), completed: !!r.completed, at: r.created_at,
      })),
    };
  });

  /** Lightweight per-track counters for the library list (owner/editors). */
  app.get('/api/analytics/counts', async (req) => {
    const user = requireUser(req);
    const pids = access.projectIds(user.id).filter((pid) => can(access.projectRole(user.id, pid), 'edit'));
    if (!pids.length) return {};
    const rows = db.sql.prepare(
      `SELECT track_id, COUNT(*) AS plays FROM plays WHERE counted=1 AND (user_id IS NULL OR user_id<>?) AND project_id IN (${pids.map(() => '?').join(',')}) GROUP BY track_id`,
    ).all(user.id, ...pids) as { track_id: string; plays: number }[];
    return Object.fromEntries(rows.map((r) => [r.track_id, r.plays]));
  });
}
