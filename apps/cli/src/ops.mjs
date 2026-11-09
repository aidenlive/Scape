// Library operations shared by CLI commands and MCP tools. Each returns plain JSON.
import { openSync, readSync, closeSync, statSync } from 'node:fs';
import { basename } from 'node:path';
import { CliError, nextVersionLabel, pickColor, songKey, titleFromFilename, mimeFor, uuid } from './client.mjs';

const PART = 8 * 1024 * 1024; // multiple of the server's 256 KiB chunk

const userName = (lib, id) => (id ? lib.users.get(id)?.name ?? null : null);

function trackSummary(lib, t) {
  const versions = lib.all('versions').filter((v) => v.trackId === t.id).sort((a, b) => a.createdAt - b.createdAt);
  const current = versions.find((v) => v.id === t.currentVersionId) ?? versions[versions.length - 1] ?? null;
  return {
    id: t.id, title: t.title, projectId: t.projectId, position: t.position, bpm: t.bpm, key: t.musicalKey, tags: t.tags, starred: t.starred,
    versions: versions.length, currentVersion: current ? { id: current.id, label: current.label, duration: current.audio?.duration ?? 0 } : null,
    updatedAt: t.updatedAt,
  };
}

export async function listProjects(client) {
  const lib = await client.library();
  return lib.all('projects').sort((a, b) => b.updatedAt - a.updatedAt).map((p) => ({
    id: p.id, title: p.title, artist: p.artist, owner: userName(lib, p.ownerId), pinned: p.pinned,
    tracks: lib.all('tracks').filter((t) => t.projectId === p.id).length, updatedAt: p.updatedAt,
  }));
}

export async function listTracks(client, projectId) {
  const lib = await client.library();
  if (projectId && !lib.get('projects', projectId)) throw new CliError(`Project ${projectId} not found.`);
  const live = new Set(lib.all('projects').map((p) => p.id));
  return lib.all('tracks')
    .filter((t) => (projectId ? t.projectId === projectId : live.has(t.projectId)))
    .sort((a, b) => (projectId ? a.position - b.position : b.updatedAt - a.updatedAt))
    .map((t) => ({ ...trackSummary(lib, t), project: lib.get('projects', t.projectId)?.title ?? null }));
}

export async function getTrack(client, trackId) {
  const lib = await client.library();
  const t = lib.get('tracks', trackId);
  if (!t) throw new CliError(`Track ${trackId} not found.`);
  const versions = lib.all('versions').filter((v) => v.trackId === t.id).sort((a, b) => a.createdAt - b.createdAt);
  const notes = lib.all('comments').filter((c) => c.trackId === t.id);
  return {
    ...trackSummary(lib, t),
    project: lib.get('projects', t.projectId)?.title ?? null,
    notes: { total: notes.length, open: notes.filter((c) => !c.resolved).length },
    versionList: versions.map((v) => ({
      id: v.id, label: v.label, current: v.id === (t.currentVersionId ?? versions[versions.length - 1]?.id), filename: v.filename, size: v.size,
      uploaded: !!v.blobId, source: v.source, createdAt: v.createdAt, audio: v.audio,
    })),
  };
}

export async function listNotes(client, trackId) {
  const lib = await client.library();
  if (!lib.get('tracks', trackId)) throw new CliError(`Track ${trackId} not found.`);
  return lib.all('comments').filter((c) => c.trackId === trackId)
    .sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity) || a.createdAt - b.createdAt)
    .map((c) => ({ id: c.id, author: c.authorName, body: c.body, at: c.at, atEnd: c.atEnd, versionId: c.versionId, resolved: c.resolved, createdAt: c.createdAt }));
}

/** @param {{ trackId: string, body: string, at?: number|null, versionId?: string|null }} n */
export async function addNote(client, n) {
  if (!n.body?.trim()) throw new CliError('A note needs text.', 2);
  const id = uuid();
  await client.push([{ table: 'comments', record: { id, trackId: n.trackId, versionId: n.versionId ?? null, body: n.body.trim(), at: n.at ?? null } }]);
  return { id, trackId: n.trackId, body: n.body.trim(), at: n.at ?? null };
}

/**
 * @param {{ targetType: 'project'|'track'|'collection', targetId: string, title?: string, password?: string, expiresAt?: number|null,
 *   allowDownload?: boolean, allowComments?: boolean, showVersions?: boolean, maxPlays?: number|null, requireName?: boolean }} o
 */
export async function createShare(client, o) {
  if (!['project', 'track', 'collection'].includes(o.targetType)) throw new CliError('Share target must be project, track or collection.', 2);
  const body = { targetType: o.targetType, targetId: o.targetId };
  for (const k of ['title', 'password', 'expiresAt', 'allowDownload', 'allowComments', 'showVersions', 'maxPlays', 'requireName']) if (o[k] !== undefined) body[k] = o[k];
  const { link } = await client.post('/api/shares', body);
  return linkSummary(client, link);
}

function linkSummary(client, l) {
  return {
    id: l.id, title: l.title, url: `${client.server}/s/${l.token}`, targetType: l.targetType, targetId: l.targetId,
    allowDownload: l.allowDownload, allowComments: l.allowComments, showVersions: l.showVersions, hasPassword: l.hasPassword,
    expiresAt: l.expiresAt, maxPlays: l.maxPlays, playCount: l.playCount, revoked: l.revoked,
  };
}

export async function listLinks(client) {
  const lib = await client.library();
  return lib.all('shareLinks').sort((a, b) => b.createdAt - a.createdAt).map((l) => linkSummary(client, l));
}

/** @param {{ projectId?: string, trackId?: string, days?: number }} q */
export async function analytics(client, q = {}) {
  const p = new URLSearchParams({ days: String(q.days ?? 30) });
  if (q.projectId) p.set('projectId', q.projectId);
  if (q.trackId) p.set('trackId', q.trackId);
  return client.get(`/api/analytics?${p}`);
}

/** @param {{ projectId: string, allVersions?: boolean, includeStems?: boolean }} o */
export async function exportUrl(client, o) {
  const r = await client.post('/api/export-url', { projectId: o.projectId, allVersions: !!o.allVersions, includeStems: !!o.includeStems });
  return { url: client.server + r.url };
}

/** @param {{ versionId: string, model?: string, twoStems?: string|null }} o */
export async function stems(client, o) {
  const { job } = await client.post('/api/stems', { versionId: o.versionId, model: o.model, twoStems: o.twoStems ?? null });
  return { id: job.id, status: job.status, model: job.model, twoStems: job.twoStems, versionId: job.versionId };
}

/** Resumable upload of one file; returns the server's UploadResponse. */
async function uploadBlob(client, path, onProgress) {
  const size = statSync(path).size;
  if (!size) throw new CliError(`${path} is empty.`);
  const filename = basename(path);
  const s = await client.post('/api/uploads', { filename, size, mime: mimeFor(filename), kind: 'audio' });
  let received = s.received ?? 0;
  const fd = openSync(path, 'r');
  try {
    let attempt = 0;
    while (received < size) {
      const len = Math.min(PART, size - received);
      const buf = Buffer.alloc(len);
      readSync(fd, buf, 0, len, received);
      try {
        const r = await client.request('PUT', `/api/uploads/${s.uploadId}?offset=${received}`, { body: new Uint8Array(buf.buffer, buf.byteOffset, buf.length) });
        received = r.received;
        attempt = 0;
        onProgress?.(received, size);
      } catch (e) {
        if (++attempt > 5) throw e;
        await new Promise((res) => setTimeout(res, 500 * 2 ** attempt));
        received = (await client.get(`/api/uploads/${s.uploadId}`)).received;
      }
    }
  } finally {
    closeSync(fd);
  }
  return client.post(`/api/uploads/${s.uploadId}/complete`, {});
}

/**
 * Upload files into a project, matching filenames to existing tracks the same
 * way the web client does: `Song v2.wav` becomes a new version of "Song".
 * @param {string[]} files
 * @param {{ projectId?: string, newProjectTitle?: string, onProgress?: (file: string, loaded: number, total: number) => void }} o
 */
export async function upload(client, files, o = {}) {
  if (!files.length) throw new CliError('Name at least one file to upload.', 2);
  const lib = await client.library();
  let projectId = o.projectId;
  const ops = [];
  if (projectId) {
    if (!lib.get('projects', projectId)) throw new CliError(`Project ${projectId} not found.`);
  } else {
    projectId = uuid();
    const title = o.newProjectTitle ?? (files.length === 1 ? titleFromFilename(basename(files[0])) : `Uploads · ${new Date().toLocaleDateString('en', { month: 'short', day: 'numeric' })}`);
    ops.push({ table: 'projects', record: { id: projectId, title, color: pickColor(projectId) } });
  }
  const tracks = lib.all('tracks').filter((t) => t.projectId === projectId);
  const byKey = new Map(tracks.map((t) => [songKey(t.title), t]));
  let position = tracks.reduce((m, t) => Math.max(m, t.position), 0);
  const versionsOf = (trackId) => lib.all('versions').filter((v) => v.trackId === trackId);
  const added = new Map();
  const result = [];
  if (ops.length) await client.push(ops);
  for (const file of files) {
    const res = await uploadBlob(client, file, (l, t) => o.onProgress?.(file, l, t));
    const name = basename(file);
    const key = songKey(name);
    let track = byKey.get(key);
    const batch = [];
    if (!track) {
      track = { id: uuid(), title: titleFromFilename(name), projectId };
      byKey.set(key, track);
      batch.push({ table: 'tracks', record: { id: track.id, projectId, title: track.title, position: ++position } });
    }
    const existing = [...versionsOf(track.id), ...(added.get(track.id) ?? [])];
    const label = nextVersionLabel(existing);
    const versionId = uuid();
    batch.push({ table: 'versions', record: { id: versionId, trackId: track.id, label, blobId: res.blobId, filename: name, source: 'upload', ...(res.peaks ? { peaks: res.peaks } : {}), ...(res.audio ? { audio: res.audio } : {}) } });
    batch.push({ table: 'tracks', record: { id: track.id, currentVersionId: versionId } });
    await client.push(batch);
    added.set(track.id, [...(added.get(track.id) ?? []), { label }]);
    result.push({ file: name, trackId: track.id, track: track.title, versionId, label, duration: res.audio?.duration ?? null });
  }
  return { projectId, uploads: result };
}
