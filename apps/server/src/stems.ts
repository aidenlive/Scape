import type { FastifyInstance } from 'fastify';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { can, extOf, uuid, type StemJob, type StemModel, type Stem } from '@aidenlive/scape-core';
import type { Ctx } from './context.ts';
import { HttpError, bad, forbidden, notFound, requireUser } from './http.ts';

/**
 * AI stem separation powered by Demucs (MIT licensed, runs fully on your own
 * hardware). Jobs are queued in the database and processed by an in-process
 * worker that shells out to `python -m demucs`.
 */
const MODELS: StemModel[] = ['htdemucs', 'htdemucs_ft', 'htdemucs_6s', 'mdx_extra'];
const TWO_STEMS = ['vocals', 'drums', 'bass', 'other'];

export async function detectStems(ctx: Ctx): Promise<boolean> {
  if (!ctx.cfg.stemsEnabled) return false;
  return new Promise((resolve) => {
    const p = spawn(ctx.cfg.stemsPython, ['-c', 'import demucs, torch; print(demucs.__version__)'], { stdio: 'ignore' });
    p.on('error', () => resolve(false));
    p.on('close', (code) => resolve(code === 0));
  });
}

const running = new Map<string, ChildProcess>();

function scopeOf(ctx: Ctx, versionId: string) {
  const v = ctx.db.getRecord('versions', versionId)!;
  const t = ctx.db.getRecord('tracks', v.trackId)!;
  return { projectId: t.projectId, track: t, version: v };
}

function saveJob(ctx: Ctx, job: StemJob) {
  const s = scopeOf(ctx, job.versionId);
  return ctx.db.tx(() => ctx.db.putRecord('stemJobs', job, { ownerId: job.ownerId, projectId: s.projectId, parentId: job.versionId }));
}

export function stemRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, access } = ctx;

  app.post('/api/stems', async (req) => {
    const user = requireUser(req);
    if (!ctx.stemsAvailable) throw new HttpError(501, 'stems_unavailable', 'Stem separation is not installed on this server. See docs/self-hosting.md#stems.');
    const b = (req.body ?? {}) as { versionId?: string; model?: StemModel; twoStems?: string | null };
    const v = b.versionId ? db.getRecord('versions', b.versionId) : undefined;
    if (!v || !v.blobId || v.deletedAt) throw notFound('Version not found.');
    if (!can(access.versionRole(user.id, v.id), 'upload')) throw forbidden('You cannot create stems for this track.');
    const model = MODELS.includes(b.model as StemModel) ? b.model! : 'htdemucs';
    const twoStems = b.twoStems && TWO_STEMS.includes(b.twoStems) ? b.twoStems : null;
    if (model === 'htdemucs_6s' && twoStems) throw bad('The six-stem model cannot be combined with two-stem mode.');
    const active = db.listRecords('stemJobs', "parent_id=? AND json_extract(data,'$.status') IN ('queued','running')", v.id);
    if (active.length) return { job: active[0] };
    const now = Date.now();
    const job: StemJob = { id: uuid(), versionId: v.id, ownerId: user.id, model, twoStems, status: 'queued', progress: 0, error: null, createdAt: now, updatedAt: now, deletedAt: null, rev: 0 };
    const saved = saveJob(ctx, job);
    ctx.emitProject(scopeOf(ctx, v.id).projectId, user.id);
    ctx.stemsWake();
    return { job: saved };
  });

  app.delete('/api/stems/jobs/:id', async (req) => {
    const user = requireUser(req);
    const job = db.getRecord('stemJobs', (req.params as { id: string }).id);
    if (!job) throw notFound();
    if (job.ownerId !== user.id && !can(access.versionRole(user.id, job.versionId), 'edit')) throw forbidden();
    running.get(job.id)?.kill('SIGTERM');
    if (job.status === 'queued' || job.status === 'running') saveJob(ctx, { ...job, status: 'canceled', updatedAt: Date.now() });
    ctx.emitProject(scopeOf(ctx, job.versionId).projectId, job.ownerId);
    return { ok: true };
  });

  /** Delete a whole stem set (all stems produced by one job). */
  app.delete('/api/stems/sets/:jobId', async (req) => {
    const user = requireUser(req);
    const job = db.getRecord('stemJobs', (req.params as { jobId: string }).jobId);
    if (!job) throw notFound();
    if (!can(access.versionRole(user.id, job.versionId), 'edit')) throw forbidden();
    const stems = db.listRecords('stems', "json_extract(data,'$.jobId')=?", job.id);
    db.tx(() => {
      for (const s of stems) db.purgeRecord('stems', s.id);
      db.purgeRecord('stemJobs', job.id);
    });
    for (const s of stems) await ctx.storage.remove(s.blobId);
    ctx.emitProject(scopeOf(ctx, job.versionId).projectId, job.ownerId);
    return { ok: true };
  });
}

export function startStemWorker(ctx: Ctx) {
  let busy = 0;
  // Jobs interrupted by a restart go back to the queue.
  for (const j of ctx.db.listRecords('stemJobs', "json_extract(data,'$.status')='running'")) saveJob(ctx, { ...j, status: 'queued', progress: 0, updatedAt: Date.now() });

  const pump = () => {
    if (!ctx.stemsAvailable) return;
    while (busy < ctx.cfg.stemsConcurrency) {
      const next = ctx.db.listRecords('stemJobs', "json_extract(data,'$.status')='queued' AND deleted_at IS NULL ORDER BY json_extract(data,'$.createdAt') LIMIT 1")[0];
      if (!next) return;
      busy++;
      saveJob(ctx, { ...next, status: 'running', progress: 0, updatedAt: Date.now() });
      process(ctx, next).finally(() => { busy--; pump(); });
    }
  };
  ctx.stemsWake = pump;
  const t = setInterval(pump, 15_000);
  t.unref();
  pump();
}

async function process(ctx: Ctx, job: StemJob) {
  const { storage, db } = ctx;
  const work = join(ctx.cfg.tmpDir, `stems-${job.id}`);
  const { projectId, track, version } = scopeOf(ctx, job.versionId);
  const update = (patch: Partial<StemJob>) => {
    const cur = db.getRecord('stemJobs', job.id);
    if (!cur || cur.status === 'canceled') return cur;
    const saved = saveJob(ctx, { ...cur, ...patch, updatedAt: Date.now() });
    ctx.emitProject(projectId, job.ownerId);
    return saved;
  };
  const temps: string[] = [];
  try {
    await mkdir(work, { recursive: true });
    const blob = storage.get(version.blobId!);
    if (!blob) throw new Error('Source audio is missing.');
    const raw = await storage.toTempFile(blob, '.' + (extOf(blob.filename) || 'wav'));
    temps.push(raw);
    let input = raw;
    if (ctx.media.available) {
      input = join(work, 'input.wav');
      await ctx.media.transcode(raw, input, 'wav');
    }
    const args = ['-m', 'demucs', '-n', job.model, '-d', ctx.cfg.stemsDevice, '--flac', '-o', work, '--filename', '{stem}.{ext}'];
    if (job.twoStems) args.push('--two-stems', job.twoStems);
    args.push(input);
    await new Promise<void>((resolve, reject) => {
      const p = spawn(ctx.cfg.stemsPython, args, { stdio: ['ignore', 'pipe', 'pipe'] });
      running.set(job.id, p);
      let lastPct = -1;
      let tail = '';
      const onData = (d: Buffer) => {
        const s = d.toString();
        tail = (tail + s).slice(-4000);
        const matches = [...s.matchAll(/(\d{1,3})%\|/g)];
        if (matches.length) {
          const pct = Number(matches[matches.length - 1][1]);
          if (pct !== lastPct && (pct - lastPct >= 3 || pct === 100)) {
            lastPct = pct;
            const cur = update({ progress: Math.min(0.97, pct / 100) });
            if (cur) ctx.emit(job.ownerId, { type: 'stem_progress', data: { jobId: job.id, progress: cur.progress } });
          }
        }
      };
      p.stdout.on('data', onData);
      p.stderr.on('data', onData);
      p.on('error', reject);
      p.on('close', (code, signal) => {
        running.delete(job.id);
        if (signal) reject(new Error('canceled'));
        else if (code !== 0) {
          if (/urlopen error|URLError|HTTP Error 4|ConnectionError/.test(tail)) reject(new Error(`Couldn't download the ${job.model} model. The server needs internet access the first time a model is used (weights are cached in TORCH_HOME afterwards).`));
          else reject(new Error(tail.split('\n').filter(Boolean).slice(-3).join(' ').slice(0, 500) || `demucs exited with ${code}`));
        }
        else resolve();
      });
    });
    const outDir = join(work, job.model);
    const files = (await readdir(outDir)).filter((f) => f.endsWith('.flac'));
    if (!files.length) throw new Error('Demucs produced no stems.');
    for (const f of files) {
      const name = f.replace(/\.flac$/, '');
      const path = join(outDir, f);
      const row = await storage.putFile({ id: uuid(), ownerId: job.ownerId, kind: 'stem', filename: `${track.title} - ${name}.flac`, mime: 'audio/flac' }, path);
      const audio = await ctx.media.probe(path);
      const peaks = (await ctx.media.peaks(path)) ?? [];
      db.run('UPDATE blobs SET audio=?, peaks=? WHERE id=?', audio ? JSON.stringify(audio) : null, JSON.stringify(peaks), row.id);
      const now = Date.now();
      const stem: Stem = { id: uuid(), jobId: job.id, versionId: version.id, ownerId: job.ownerId, name, blobId: row.id, size: row.size, duration: audio?.duration ?? version.audio.duration, peaks, createdAt: now, updatedAt: now, deletedAt: null, rev: 0 };
      db.tx(() => {
        db.putRecord('stems', stem, { ownerId: job.ownerId, projectId, parentId: version.id });
        db.run('INSERT OR IGNORE INTO blob_refs (blob_id,tbl,record_id,project_id,owner_id) VALUES (?,?,?,?,?)', row.id, 'stems', stem.id, projectId, job.ownerId);
      });
    }
    update({ status: 'done', progress: 1 });
    ctx.notify(job.ownerId, 'stems_ready', { title: `Stems are ready for “${track.title}”`, body: `${files.length} stems · ${version.label}`, href: `/track/${track.id}?tab=stems`, data: { trackId: track.id, jobId: job.id } });
  } catch (e) {
    const msg = (e as Error).message;
    const cur = db.getRecord('stemJobs', job.id);
    if (cur && cur.status !== 'canceled') {
      update({ status: 'failed', error: msg });
      ctx.notify(job.ownerId, 'stems_failed', { title: `Stem separation failed for “${track.title}”`, body: msg.slice(0, 200), href: `/track/${track.id}?tab=stems` });
    }
  } finally {
    for (const t of temps) await rm(t, { force: true });
    await rm(work, { recursive: true, force: true });
  }
}
