import type { FastifyInstance } from 'fastify';
import { PassThrough } from 'node:stream';
import { extOf, folderPath, formatTime, type Project, type Folder } from '@aidenlive/scape-core';
import type { Ctx } from '../context.ts';
import { readToken, signToken } from '../crypto.ts';
import { bad, contentDisposition, forbidden, requireUser } from '../http.ts';
import { ZipWriter, safeName } from '../zip.ts';

interface ExportSpec { u: string; p?: string; all?: boolean; stems?: boolean }

export function exportRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, access, storage } = ctx;

  app.post('/api/export-url', async (req) => {
    const user = requireUser(req);
    const b = (req.body ?? {}) as { projectId?: string; allVersions?: boolean; includeStems?: boolean };
    if (b.projectId) {
      const role = access.projectRole(user.id, b.projectId);
      if (!role || role === 'viewer') throw forbidden('You cannot export this project.');
    }
    const t = signToken({ u: user.id, p: b.projectId, all: !!b.allVersions, stems: !!b.includeStems, exp: Date.now() + 30 * 60_000 } satisfies ExportSpec & { exp: number });
    return { url: `/api/export?t=${t}` };
  });

  app.get('/api/export', async (req, reply) => {
    const spec = readToken<ExportSpec>((req.query as { t?: string }).t);
    if (!spec) throw forbidden('This export link has expired.');
    const projects: Project[] = spec.p
      ? [db.getRecord('projects', spec.p)].filter(Boolean) as Project[]
      : db.listRecords('projects', 'owner_id=? AND deleted_at IS NULL', spec.u);
    if (!projects.length) throw bad('Nothing to export.');
    const folders = db.listRecords('folders', 'owner_id=? AND deleted_at IS NULL', spec.u) as Folder[];
    const name = spec.p ? `${safeName(projects[0].title)}.zip` : `Scape Library ${new Date().toISOString().slice(0, 10)}.zip`;
    const out = new PassThrough();
    reply.header('content-type', 'application/zip');
    reply.header('content-disposition', contentDisposition(name));
    reply.header('cache-control', 'no-store');
    reply.send(out);
    const zip = new ZipWriter(out);
    const manifest: unknown[] = [];
    try {
      for (const p of projects) {
        const dir = [...(spec.p ? [] : folderPath(folders, p.folderId).map((f) => safeName(f.name))), safeName(p.title)].join('/');
        const tracks = db.listRecords('tracks', 'project_id=? AND deleted_at IS NULL', p.id).sort((a, b) => a.position - b.position);
        if (p.artworkBlobId) {
          const art = storage.get(p.artworkBlobId);
          if (art) await zip.add(`${dir}/cover.${extOf(art.filename) || 'jpg'}`, art.size, storage.read(art));
        }
        const pm = { project: p, tracks: [] as unknown[] };
        let i = 0;
        for (const t of tracks) {
          i++;
          const num = String(i).padStart(2, '0');
          const versions = db.listRecords('versions', 'parent_id=? AND deleted_at IS NULL', t.id).filter((v) => v.blobId).sort((a, b) => a.createdAt - b.createdAt);
          const current = versions.find((v) => v.id === t.currentVersionId) ?? versions[versions.length - 1];
          const comments = db.listRecords('comments', 'parent_id=? AND deleted_at IS NULL', t.id).sort((a, b) => (a.at ?? -1) - (b.at ?? -1));
          if (current) {
            const blob = storage.get(current.blobId!);
            if (blob) await zip.add(`${dir}/${num} ${safeName(t.title)}.${extOf(current.filename) || 'audio'}`, blob.size, storage.read(blob), new Date(current.createdAt));
          }
          if (spec.all) {
            for (const v of versions) {
              const blob = storage.get(v.blobId!);
              if (blob) await zip.add(`${dir}/Versions/${num} ${safeName(t.title)}/${safeName(v.label)} - ${safeName(v.filename)}`, blob.size, storage.read(blob), new Date(v.createdAt));
            }
          }
          if (spec.stems) {
            for (const v of versions) {
              for (const s of db.listRecords('stems', 'parent_id=? AND deleted_at IS NULL', v.id)) {
                const blob = storage.get(s.blobId);
                if (blob) await zip.add(`${dir}/Stems/${num} ${safeName(t.title)} (${safeName(v.label)})/${safeName(s.name)}.flac`, blob.size, storage.read(blob));
              }
            }
          }
          const lines = [`${t.title}`, `${'='.repeat(Math.max(3, t.title.length))}`, ''];
          if (t.bpm) lines.push(`BPM: ${t.bpm}`);
          if (t.musicalKey) lines.push(`Key: ${t.musicalKey}`);
          if (t.tags.length) lines.push(`Tags: ${t.tags.join(', ')}`);
          if (t.notes) lines.push('', t.notes);
          if (comments.length) {
            lines.push('', 'Notes', '-----');
            for (const c of comments) lines.push(`[${c.at === null ? 'general' : formatTime(c.at)}] ${c.authorName}: ${c.body}${c.resolved ? ' (resolved)' : ''}`);
          }
          if (lines.length > 3 || t.notes) {
            const buf = Buffer.from(lines.join('\n') + '\n', 'utf8');
            await zip.add(`${dir}/Notes/${num} ${safeName(t.title)}.txt`, buf.length, buf);
          }
          pm.tracks.push({ track: t, versions, comments });
        }
        manifest.push(pm);
      }
      if (!spec.p) manifest.push({ folders, collections: db.listRecords('collections', 'owner_id=? AND deleted_at IS NULL', spec.u), collectionItems: db.listRecords('collectionItems', 'owner_id=? AND deleted_at IS NULL', spec.u) });
      const json = Buffer.from(JSON.stringify({ exportedAt: new Date().toISOString(), format: 'scape-export/1', data: manifest }, null, 2));
      await zip.add('scape.json', json.length, json);
      await zip.finish();
      out.end();
    } catch (e) {
      req.log.error(e);
      out.destroy(e as Error);
    }
    return reply;
  });
}
