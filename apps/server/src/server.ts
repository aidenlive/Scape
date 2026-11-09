import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Config } from './config.ts';
import { DB } from './db.ts';
import { Storage } from './storage.ts';
import { createMedia } from './media.ts';
import { Access } from './access.ts';
import { Ctx } from './context.ts';
import { initSigning } from './crypto.ts';
import { HttpError, authenticate } from './http.ts';
import { authRoutes } from './routes/auth.ts';
import { blobRoutes } from './routes/blobs.ts';
import { syncRoutes } from './routes/sync.ts';
import { memberRoutes } from './routes/members.ts';
import { shareRoutes } from './routes/shares.ts';
import { analyticsRoutes } from './routes/analytics.ts';
import { notificationRoutes, corsHeaders } from './routes/notifications.ts';
import { libraryRoutes, startMaintenance } from './routes/library.ts';
import { exportRoutes } from './routes/export.ts';
import { stemRoutes, startStemWorker, detectStems } from './stems.ts';
import { backfillArtwork } from './artwork.ts';

declare module 'fastify' {
  interface FastifyInstance { scape: Ctx; scapeRoutes: { method: string; url: string }[] }
}

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "font-src 'self'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

export async function buildServer(cfg: Config, opts: { logger?: boolean; background?: boolean } = {}): Promise<FastifyInstance> {
  initSigning(cfg.masterKey);
  const db = new DB(cfg.dbPath);
  const storage = new Storage(cfg, db);
  const media = await createMedia(cfg.ffmpeg, cfg.ffprobe);
  const ctx = new Ctx(cfg, db, storage, media, new Access(db));
  ctx.stemsAvailable = await detectStems(ctx);

  const app = Fastify({
    logger: opts.logger === false ? false : { level: cfg.logLevel },
    bodyLimit: 16 * 1024 * 1024,
    trustProxy: cfg.trustProxy,
  });
  app.decorate('scape', ctx);
  const routes: { method: string; url: string }[] = [];
  app.decorate('scapeRoutes', routes);
  app.addHook('onRoute', (r) => {
    for (const m of [r.method].flat()) if (m !== 'HEAD' && m !== 'OPTIONS') routes.push({ method: m.toLowerCase(), url: r.url });
  });

  // CORS for native shells (Capacitor / Tauri origins) and configured web origins.
  app.addHook('onRequest', async (req, reply) => {
    const origin = req.headers.origin;
    const h = corsHeaders(origin, cfg.corsOrigins);
    for (const [k, v] of Object.entries(h)) reply.header(k, v);
    if (req.method === 'OPTIONS' && req.url.startsWith('/api/')) {
      reply.header('access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      reply.header('access-control-allow-headers', 'authorization,content-type,x-scape-client,x-share-session,range');
      reply.header('access-control-expose-headers', 'content-range,accept-ranges,content-length,x-scape-rendition');
      reply.header('access-control-max-age', '86400');
      return reply.code(204).send();
    }
    if (Object.keys(h).length) reply.header('access-control-expose-headers', 'content-range,accept-ranges,content-length,x-scape-rendition');
    authenticate(ctx, req);
  });

  app.addHook('onSend', async (req, reply, payload) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'no-referrer');
    reply.header('permissions-policy', 'camera=(), geolocation=(), microphone=(self)');
    if (!req.url.startsWith('/api/')) {
      reply.header('content-security-policy', CSP);
      reply.header('x-frame-options', 'DENY');
    }
    return payload;
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) return reply.code(err.statusCode).send({ error: err.code, message: err.message });
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.code(status).send({ error: 'bad_request', message: (err as Error).message });
    req.log.error(err);
    return reply.code(500).send({ error: 'internal', message: 'Something went wrong on the server.' });
  });

  authRoutes(app, ctx);
  blobRoutes(app, ctx);
  syncRoutes(app, ctx);
  memberRoutes(app, ctx);
  shareRoutes(app, ctx);
  analyticsRoutes(app, ctx);
  notificationRoutes(app, ctx);
  libraryRoutes(app, ctx);
  exportRoutes(app, ctx);
  stemRoutes(app, ctx);

  app.get('/api/health', async () => ({ ok: true, rev: db.currentRev() }));

  // Web client (single-page app) with history-API fallback.
  if (cfg.webDir && existsSync(join(cfg.webDir, 'index.html'))) {
    await app.register(fastifyStatic, {
      root: cfg.webDir,
      wildcard: false,
      index: ['index.html'],
      setHeaders(res, path) {
        if (/\/assets\//.test(path)) res.setHeader('cache-control', 'public, max-age=31536000, immutable');
        else res.setHeader('cache-control', 'no-cache');
      },
    });
    app.get('/*', (req, reply) => {
      const url = req.url.split('?')[0];
      if (url.startsWith('/api/')) return reply.code(404).send({ error: 'not_found', message: 'Not found.' });
      const file = join(cfg.webDir!, url);
      if (url !== '/' && file.startsWith(cfg.webDir!) && existsSync(file) && !url.endsWith('/')) return reply.sendFile(url.slice(1));
      reply.header('cache-control', 'no-cache');
      return reply.sendFile('index.html');
    });
  }

  app.setNotFoundHandler((req, reply) => reply.code(404).send({ error: 'not_found', message: `No route for ${req.method} ${req.url.split('?')[0]}` }));

  if (opts.background !== false) {
    startMaintenance(ctx);
    startStemWorker(ctx);
    app.addHook('onReady', async () => { void backfillArtwork(ctx, app.log); });
  }
  app.addHook('onClose', async () => db.sql.close());
  return app;
}
