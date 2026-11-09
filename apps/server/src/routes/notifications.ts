import type { FastifyInstance } from 'fastify';
import type { Notification } from '@aidenlive/scape-core';
import type { Ctx, AppEvent } from '../context.ts';
import { requireUser } from '../http.ts';

interface NRow { id: string; user_id: string; kind: string; title: string; body: string; href: string | null; data: string; read_at: number | null; created_at: number }

const toNote = (r: NRow): Notification => ({
  id: r.id, userId: r.user_id, kind: r.kind as Notification['kind'], title: r.title, body: r.body, href: r.href,
  data: JSON.parse(r.data), readAt: r.read_at, createdAt: r.created_at,
});

export function notificationRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db } = ctx;

  app.get('/api/notifications', async (req) => {
    const user = requireUser(req);
    const q = req.query as { before?: string; limit?: string };
    const before = Number(q.before ?? Date.now() + 1);
    const limit = Math.min(100, Number(q.limit ?? 50));
    const items = db.all<NRow>('SELECT * FROM notifications WHERE user_id=? AND created_at<? ORDER BY created_at DESC LIMIT ?', user.id, before, limit).map(toNote);
    const unread = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND read_at IS NULL', user.id)!.n;
    return { items, unread };
  });

  app.post('/api/notifications/read', async (req) => {
    const user = requireUser(req);
    const b = (req.body ?? {}) as { ids?: string[]; all?: boolean };
    const now = Date.now();
    if (b.all) db.run('UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL', now, user.id);
    else for (const id of (b.ids ?? []).slice(0, 500)) db.run('UPDATE notifications SET read_at=? WHERE id=? AND user_id=?', now, id, user.id);
    ctx.emit(user.id, { type: 'notification', data: null });
    return { ok: true };
  });

  app.delete('/api/notifications', async (req) => {
    const user = requireUser(req);
    db.run('DELETE FROM notifications WHERE user_id=? AND read_at IS NOT NULL', user.id);
    return { ok: true };
  });

  /**
   * Server-sent events: `sync` (pull now), `notification`, `stem_progress`.
   * Clients read this with fetch() so the bearer token stays in a header.
   */
  app.get('/api/events', async (req, reply) => {
    const user = requireUser(req);
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
      ...corsHeaders(req.headers.origin, ctx.cfg.corsOrigins),
    });
    const send = (ev: AppEvent) => res.write(`event: ${ev.type}\ndata: ${JSON.stringify(ev.data ?? null)}\n\n`);
    res.write(': connected\n\n');
    send({ type: 'sync' });
    const handler = (ev: AppEvent) => send(ev);
    ctx.bus.on(`user:${user.id}`, handler);
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    req.raw.on('close', () => {
      clearInterval(ping);
      ctx.bus.off(`user:${user.id}`, handler);
    });
  });
}

export function corsHeaders(origin: string | undefined, allowed: string[]): Record<string, string> {
  if (!origin || !allowed.includes(origin)) return {};
  return { 'access-control-allow-origin': origin, vary: 'Origin' };
}
