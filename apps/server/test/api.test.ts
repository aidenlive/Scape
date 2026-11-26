import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { loadConfig } from '../src/config.ts';
import { buildServer } from '../src/server.ts';
import { CHUNK_SIZE } from '../src/crypto.ts';
import { OPERATIONS } from '@aidenlive/scape-core';

let app: FastifyInstance;
let dir: string;
let hasFfmpeg = true;

const H = (token?: string, extra: Record<string, string> = {}) => ({ ...(token ? { authorization: `Bearer ${token}` } : {}), ...extra });

async function json(method: string, url: string, token?: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await app.inject({ method: method as 'GET', url, headers: H(token, headers), payload: body as object });
  return { status: r.statusCode, body: r.body ? (() => { try { return JSON.parse(r.body); } catch { return r.body; } })() : null, raw: r };
}

async function register(email: string, name = 'Test') {
  const r = await json('POST', '/api/auth/register', undefined, { email, name, password: 'correct horse battery' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body as { token: string; user: { id: string } };
}

async function upload(token: string, file: Buffer, filename: string) {
  const start = await json('POST', '/api/uploads', token, { filename, size: file.length });
  assert.equal(start.status, 200, JSON.stringify(start.body));
  const { uploadId, chunkSize } = start.body;
  const partSize = chunkSize * 2;
  for (let off = 0; off < file.length; off += partSize) {
    const part = file.subarray(off, off + partSize);
    const r = await app.inject({ method: 'PUT', url: `/api/uploads/${uploadId}?offset=${off}`, headers: { ...H(token), 'content-type': 'application/octet-stream' }, payload: part });
    assert.equal(r.statusCode, 200, r.body);
  }
  const done = await json('POST', `/api/uploads/${uploadId}/complete`, token, {});
  assert.equal(done.status, 200, JSON.stringify(done.body));
  return done.body as { blobId: string; audio: { duration: number; codec: string; lossless: boolean } | null; peaks: number[] | null; sha256: string };
}

function makeAudio(name: string, args: string[]): Buffer {
  const p = join(dir, name);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', '-ac', '2', ...args, p]);
  return readFileSync(p);
}

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'scape-test-'));
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { hasFfmpeg = false; }
  const cfg = loadConfig({ dataDir: dir, masterKey: randomBytes(32), logLevel: 'error', webDir: null });
  app = await buildServer(cfg, { logger: false, background: false });
});

after(async () => {
  await app.close();
  rmSync(dir, { recursive: true, force: true });
});

test('end-to-end: library, encryption, streaming, sharing, collaboration, export', async (t) => {
  const info = await json('GET', '/api/info');
  assert.equal(info.body.needsSetup, true);

  const alice = await register('alice@example.com', 'Alice');
  const bob = await register('bob@example.com', 'Bob');
  assert.equal((await json('GET', '/api/me', alice.token)).body.user.isAdmin, true, 'first user is admin');
  assert.equal((await json('GET', '/api/me', bob.token)).body.user.isAdmin, false);

  const bad = await json('POST', '/api/auth/login', undefined, { email: 'alice@example.com', password: 'nope' });
  assert.equal(bad.status, 401);
  const login = await json('POST', '/api/auth/login', undefined, { email: 'ALICE@example.com', password: 'correct horse battery' });
  assert.equal(login.status, 200);

  if (!hasFfmpeg) { t.skip('ffmpeg missing'); return; }

  // --- upload a 24-bit WAV through the resumable API, spanning several chunks
  const wav = makeAudio('a.wav', ['-c:a', 'pcm_s24le', '-ar', '96000']);
  assert.ok(wav.length > CHUNK_SIZE * 3);
  const up = await upload(alice.token, wav, 'Night Drive v1.wav');
  assert.equal(up.audio?.codec, 'pcm_s24le');
  assert.equal(up.audio?.lossless, true);
  assert.ok(Math.abs(up.audio!.duration - 3) < 0.05);
  assert.ok(up.peaks && up.peaks.length === 2400);

  // at-rest encryption: the stored file must not contain the plaintext header
  const stored = readFileSync(join(dir, 'blobs', up.blobId.slice(0, 2), up.blobId.slice(2, 4), `${up.blobId}.scp`));
  assert.equal(stored.includes(wav.subarray(0, 64)), false);

  // --- create project / track / version via sync
  const projectId = randomUUID(), trackId = randomUUID(), versionId = randomUUID();
  const now = Date.now();
  const push = await json('POST', '/api/sync/push', alice.token, {
    ops: [
      { opId: randomUUID(), table: 'projects', at: now, record: { id: projectId, title: 'Midnight EP', artist: 'Alice' } },
      { opId: randomUUID(), table: 'tracks', at: now, record: { id: trackId, projectId, title: 'Night Drive' } },
      { opId: randomUUID(), table: 'versions', at: now, record: { id: versionId, trackId, label: 'v1', blobId: up.blobId, filename: 'Night Drive v1.wav' } },
      { opId: randomUUID(), table: 'tracks', at: now + 1, record: { id: trackId, currentVersionId: versionId, bpm: 92 } },
    ],
  });
  assert.deepEqual(push.body.rejected, []);
  assert.equal(push.body.applied.length, 4);

  // bob cannot touch alice's project
  const sneaky = await json('POST', '/api/sync/push', bob.token, { ops: [{ opId: randomUUID(), table: 'tracks', at: now, record: { id: randomUUID(), projectId, title: 'x' } }] });
  assert.equal(sneaky.body.rejected.length, 1);

  const pull = await json('GET', '/api/sync/pull?since=0', alice.token);
  assert.equal(pull.body.changes.versions[0].audio.sampleRate, 96000, 'server-measured audio info wins');
  assert.equal((await json('GET', '/api/sync/pull?since=0', bob.token)).body.changes.projects, undefined);

  // --- streaming with Range must return exact plaintext bytes
  const su = await json('POST', '/api/stream-url', alice.token, { blobId: up.blobId });
  assert.equal(su.status, 200);
  const start = CHUNK_SIZE - 10, end = CHUNK_SIZE * 2 + 5;
  const ranged = await app.inject({ method: 'GET', url: su.body.url, headers: { range: `bytes=${start}-${end}` } });
  assert.equal(ranged.statusCode, 206);
  assert.ok(Buffer.from(ranged.rawPayload).equals(wav.subarray(start, end + 1)));
  const whole = await app.inject({ method: 'GET', url: su.body.url });
  assert.ok(Buffer.from(whole.rawPayload).equals(wav));
  assert.equal((await json('POST', '/api/stream-url', bob.token, { blobId: up.blobId })).status, 403);
  assert.equal((await app.inject({ method: 'GET', url: su.body.url.replace(/t=.{5}/, 't=xxxxx') })).statusCode, 403);

  // --- AIFF gets a lossless FLAC playback rendition, original preserved
  const aiff = makeAudio('b.aiff', ['-c:a', 'pcm_s16be']);
  const up2 = await upload(alice.token, aiff, 'demo.aiff');
  const su2 = await json('POST', '/api/stream-url', alice.token, { blobId: up2.blobId });
  assert.equal(su2.body.rendition, 'playback');
  const orig = await json('POST', '/api/stream-url', alice.token, { blobId: up2.blobId, quality: 'original' });
  assert.equal(orig.body.rendition, 'original');
  const origBytes = await app.inject({ method: 'GET', url: orig.body.url });
  assert.ok(Buffer.from(origBytes.rawPayload).equals(aiff));

  // --- password-protected share link with downloads off
  const share = await json('POST', '/api/shares', alice.token, { targetType: 'project', targetId: projectId, password: 'hunter22', allowComments: true });
  assert.equal(share.status, 200, JSON.stringify(share.body));
  const token = share.body.link.token;
  const locked = await json('GET', `/api/s/${token}`);
  assert.equal(locked.status, 401);
  assert.equal(locked.body.locked, true);
  assert.equal((await json('POST', `/api/s/${token}/unlock`, undefined, { password: 'wrong' })).status, 401);
  const unlock = await json('POST', `/api/s/${token}/unlock`, undefined, { password: 'hunter22' });
  const ss = { 'x-share-session': unlock.body.session };
  const view = await json('GET', `/api/s/${token}`, undefined, undefined, ss);
  assert.equal(view.status, 200);
  assert.equal(view.body.tracks.length, 1);
  assert.equal(view.body.tracks[0].versions[0].filename, '', 'filenames hidden when downloads are off');
  const sstream = await json('POST', `/api/s/${token}/stream`, undefined, { versionId }, ss);
  assert.equal(sstream.status, 200);
  assert.equal((await json('POST', `/api/s/${token}/download`, undefined, { versionId }, ss)).status, 403);

  const playId = randomUUID();
  assert.equal((await json('POST', `/api/s/${token}/plays`, undefined, { id: playId, versionId, seconds: 2.9, completed: true, listenerKey: 'abc', name: 'Carol' }, ss)).status, 200);
  const cm = await json('POST', `/api/s/${token}/comments`, undefined, { name: 'Carol', body: 'Love the bridge', at: 1.5, trackId, versionId }, ss);
  assert.equal(cm.status, 200);

  const notes = await json('GET', '/api/notifications', alice.token);
  const kinds = notes.body.items.map((n: { kind: string }) => n.kind);
  assert.ok(kinds.includes('play') && kinds.includes('comment'), kinds.join(','));

  const analytics = await json('GET', '/api/analytics?days=7', alice.token);
  assert.equal(analytics.body.totalPlays, 1);
  assert.equal(analytics.body.uniqueListeners, 1);
  assert.equal(analytics.body.byLink[0].plays, 1);
  assert.equal(analytics.body.recent[0].listenerName, 'Carol');

  // revoke → 410
  await json('PATCH', `/api/shares/${share.body.link.id}`, alice.token, { revoked: true });
  assert.equal((await json('GET', `/api/s/${token}`)).status, 410);

  // --- collaboration: invite bob as commenter
  const inv = await json('POST', '/api/members', alice.token, { projectId, email: 'bob@example.com', role: 'commenter' });
  assert.equal(inv.status, 200, JSON.stringify(inv.body));
  const invites = await json('GET', '/api/invites', bob.token);
  assert.equal(invites.body.length, 1);
  await json('POST', `/api/members/${inv.body.member.id}/respond`, bob.token, { accept: true });
  const bobPull = await json('GET', '/api/sync/pull?since=0', bob.token);
  assert.equal(bobPull.body.changes.tracks.length, 1);
  assert.ok(bobPull.body.users.some((u: { name: string }) => u.name === 'Alice'));
  assert.equal((await json('POST', '/api/stream-url', bob.token, { blobId: up.blobId })).status, 200);
  // commenter can comment but not edit
  const bobOps = await json('POST', '/api/sync/push', bob.token, { ops: [
    { opId: randomUUID(), table: 'comments', at: Date.now(), record: { id: randomUUID(), trackId, body: 'Kick is too loud at 0:42', at: 42 } },
    { opId: randomUUID(), table: 'tracks', at: Date.now(), record: { id: trackId, title: 'Hijacked' } },
  ] });
  assert.equal(bobOps.body.applied.length, 1);
  assert.equal(bobOps.body.rejected.length, 1);

  // --- export zip is valid
  const ex = await json('POST', '/api/export-url', alice.token, { projectId, allVersions: true });
  const zipRes = await app.inject({ method: 'GET', url: ex.body.url });
  assert.equal(zipRes.statusCode, 200);
  const zipPath = join(dir, 'out.zip');
  writeFileSync(zipPath, zipRes.rawPayload);
  const listing = execFileSync('unzip', ['-l', zipPath]).toString();
  assert.match(listing, /01 Night Drive\.wav/);
  assert.match(listing, /scape\.json/);
  execFileSync('unzip', ['-tq', zipPath]);

  // --- trash and purge frees the blob
  await json('POST', '/api/sync/push', alice.token, { ops: [{ opId: randomUUID(), table: 'projects', at: Date.now(), record: { id: projectId, deletedAt: Date.now() } }] });
  const purge = await json('POST', '/api/trash/purge', alice.token, { table: 'projects', id: projectId });
  assert.equal(purge.status, 200);
  assert.ok([403, 404].includes((await json('POST', '/api/stream-url', alice.token, { blobId: up.blobId })).status));
  assert.equal(app.scape.storage.get(up.blobId), undefined, 'blob purged');
  const ids = await json('GET', '/api/sync/ids', bob.token);
  assert.equal(ids.body.ids.tracks, undefined, 'bob loses access after purge');
});

test('every registered API route is in the contract, and every contract route is registered', () => {
  const live = new Set(app.scapeRoutes.filter((r) => r.url.startsWith('/api/')).map((r) => `${r.method} ${r.url}`));
  const contract = new Set(OPERATIONS.map((o) => `${o.method} ${o.path}`));
  const missing = [...live].filter((r) => !contract.has(r));
  const extra = [...contract].filter((r) => !live.has(r));
  assert.deepEqual(missing, [], 'routes missing from packages/core/src/routes.ts');
  assert.deepEqual(extra, [], 'contract routes the server does not register');
});

test('an MP3 with embedded cover art gives an artless track its cover', async (t) => {
  if (!hasFfmpeg) { t.skip('ffmpeg missing'); return; }
  const carol = await register('carol@example.com', 'Carol');
  // A 64×64 PNG cover, embedded as an ID3v2 APIC frame.
  const cover = join(dir, 'cover.png');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x336699:s=64x64', '-frames:v', '1', cover]);
  const mp3Path = join(dir, 'art.mp3');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=2', '-i', cover,
    '-map', '0:a', '-map', '1:v', '-c:a', 'libmp3lame', '-b:a', '128k', '-c:v', 'png', '-disposition:v', 'attached_pic',
    '-id3v2_version', '3', '-metadata:s:v', 'title=Album cover', '-metadata:s:v', 'comment=Cover (front)', mp3Path]);
  const up = await upload(carol.token, readFileSync(mp3Path), 'With Cover.mp3');
  assert.equal(up.audio?.codec, 'mp3');
  const art = (up as { artworkBlobId?: string | null }).artworkBlobId;
  assert.ok(art, 'upload response names the embedded cover');

  // A plain MP3 has none.
  const plain = await upload(carol.token, makeAudio('plain.mp3', ['-c:a', 'libmp3lame']), 'Plain.mp3');
  assert.equal((plain as { artworkBlobId?: string | null }).artworkBlobId, null);

  const projectId = randomUUID(), trackId = randomUUID(), plainTrack = randomUUID();
  const now = Date.now();
  const push = await json('POST', '/api/sync/push', carol.token, { ops: [
    { opId: randomUUID(), table: 'projects', at: now, record: { id: projectId, title: 'Covers' } },
    { opId: randomUUID(), table: 'tracks', at: now, record: { id: trackId, projectId, title: 'With Cover' } },
    { opId: randomUUID(), table: 'versions', at: now, record: { id: randomUUID(), trackId, label: 'v1', blobId: up.blobId } },
    { opId: randomUUID(), table: 'tracks', at: now, record: { id: plainTrack, projectId, title: 'Plain' } },
    { opId: randomUUID(), table: 'versions', at: now, record: { id: randomUUID(), trackId: plainTrack, label: 'v1', blobId: plain.blobId } },
  ] });
  assert.deepEqual(push.body.rejected, []);
  const tracks = (await json('GET', '/api/sync/pull?since=0', carol.token)).body.changes.tracks as { id: string; artworkBlobId: string | null }[];
  assert.equal(tracks.find((x) => x.id === trackId)?.artworkBlobId, art);
  assert.equal(tracks.find((x) => x.id === plainTrack)?.artworkBlobId, null);

  // The iOS app asks for AAC: an MPEG-4 rendition Apple's decoders read natively.
  const aac = await json('POST', '/api/stream-url', carol.token, { blobId: plain.blobId, quality: 'aac' });
  assert.equal(aac.status, 200);
  assert.equal(aac.body.rendition, 'aac');
  const m4a = await app.inject({ method: 'GET', url: aac.body.url });
  assert.equal(m4a.statusCode, 200);
  assert.equal(m4a.rawPayload.subarray(4, 8).toString('latin1'), 'ftyp');

  // The cover is a readable JPEG.
  const img = await app.inject({ method: 'GET', url: `/api/blobs/${art}`, headers: H(carol.token) });
  assert.equal(img.statusCode, 200);
  assert.equal(img.rawPayload[0], 0xff);
  assert.equal(img.rawPayload[1], 0xd8);
});
