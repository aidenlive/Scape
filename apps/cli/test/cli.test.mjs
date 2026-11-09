import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { titleFromFilename, songKey, nextVersionLabel, parseTime, parseExpiry } from '../src/client.mjs';
import { parseArgs } from '../src/commands.mjs';
import { TOOLS } from '../src/tools.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..', '..');
const bin = join(here, '..', 'bin', 'scape.mjs');
const serverDir = join(repo, 'apps', 'server');
const tsx = createRequire(join(serverDir, 'package.json')).resolve('tsx');

let server;
let dir;
let base;
let env;
const hasFfmpeg = (() => { try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();

function freePort() {
  return new Promise((resolve) => {
    const s = createServer();
    s.listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

/** Run the CLI; returns { code, stdout, stderr }. */
function scape(args, extraEnv = {}) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [bin, ...args], { env: { ...env, ...extraEnv } });
    let stdout = '', stderr = '';
    p.stdout.on('data', (d) => (stdout += d));
    p.stderr.on('data', (d) => (stderr += d));
    p.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}
const json = async (args) => {
  const r = await scape([...args, '--json']);
  assert.equal(r.code, 0, r.stderr);
  return JSON.parse(r.stdout);
};

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'scape-cli-'));
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['--import', tsx, join(serverDir, 'src', 'index.ts')], {
    cwd: serverDir,
    env: { ...process.env, PORT: String(port), SCAPE_HOST: '127.0.0.1', SCAPE_DATA_DIR: join(dir, 'data'), SCAPE_SECRET: randomBytes(32).toString('hex'), SCAPE_STEMS: 'off', SCAPE_LOG_LEVEL: 'error', SCAPE_WEB_DIR: join(dir, 'no-web') },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let err = '';
  server.stderr.on('data', (d) => (err += d));
  for (let i = 0; i < 150; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* starting */ }
    if (server.exitCode !== null) throw new Error(`server exited: ${err}`);
    await new Promise((r) => setTimeout(r, 100));
  }
  env = { ...process.env, SCAPE_CONFIG: join(dir, 'config.json'), SCAPE_SERVER: '', SCAPE_TOKEN: '' };
  delete env.SCAPE_SERVER;
  delete env.SCAPE_TOKEN;
  const r = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'cli@scape.station.center', name: 'CLI Tester', password: 'demo-placeholder-password' }) });
  assert.equal(r.status, 200);
});

after(() => {
  server?.kill();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

test('helpers mirror the core library', () => {
  assert.equal(titleFromFilename('night_drive_v3.wav'), 'night drive');
  assert.equal(songKey('Night Drive - final mix.wav'), songKey('night_drive.aif'));
  assert.equal(nextVersionLabel([{ label: 'v1' }, { label: 'v4 louder' }]), 'v5');
  assert.equal(parseTime('1:23'), 83);
  assert.ok(parseExpiry('7d') > Date.now() + 6 * 86400_000);
  assert.deepEqual(parseArgs(['note', 't', 'hi', 'there', '--at', '1:02', '--json']), { pos: ['note', 't', 'hi', 'there'], flags: { at: '1:02', json: true } });
  assert.deepEqual(TOOLS.map((t) => t.name), ['list_projects', 'list_tracks', 'get_track', 'list_notes', 'add_note', 'create_share_link', 'list_share_links', 'get_analytics', 'export_project_url']);
});

test('usage errors exit 2, version prints', async () => {
  assert.equal((await scape(['--version'])).stdout.trim(), '1.0.0');
  assert.equal((await scape(['frobnicate'])).code, 2);
  const r = await scape(['projects']);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /No server configured/);
});

test('login, upload, notes, share, export and MCP against a real server', async (t) => {
  const bad = await scape(['login', base, 'cli@scape.station.center'], { SCAPE_PASSWORD: 'wrong-password-123' });
  assert.equal(bad.code, 1);
  assert.match(bad.stderr, /do not match/);
  const login = await scape(['login', base, 'cli@scape.station.center'], { SCAPE_PASSWORD: 'demo-placeholder-password' });
  assert.equal(login.code, 0, login.stderr);
  assert.equal(statSync(join(dir, 'config.json')).mode & 0o777, 0o600);
  assert.equal((await json(['whoami'])).user.name, 'CLI Tester');

  if (!hasFfmpeg) { t.skip('ffmpeg missing: upload path not exercised'); return; }
  const v1 = join(dir, 'Night Drive v1.wav');
  const v2 = join(dir, 'Night Drive v2.wav');
  for (const [f, hz] of [[v1, 220], [v2, 330]]) execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${hz}:duration=2`, '-c:a', 'pcm_s24le', f]);

  const up = await json(['upload', v1, '--new-project', 'Midnight EP']);
  assert.equal(up.uploads[0].label, 'v1');
  const projectId = up.projectId;
  const up2 = await json(['upload', v2, '--project', projectId]);
  assert.equal(up2.uploads[0].trackId, up.uploads[0].trackId, 'matching filename becomes a new version');
  assert.equal(up2.uploads[0].label, 'v2');

  const projects = await json(['projects']);
  assert.equal(projects[0].title, 'Midnight EP');
  assert.equal(projects[0].tracks, 1);
  const tracks = await json(['tracks', projectId]);
  assert.equal(tracks[0].title, 'Night Drive');
  assert.equal(tracks[0].currentVersion.label, 'v2');
  assert.ok(Math.abs(tracks[0].currentVersion.duration - 2) < 0.1);
  const trackId = tracks[0].id;
  const track = await json(['track', trackId]);
  assert.equal(track.versionList.length, 2);
  assert.equal(track.versionList[0].audio.codec, 'pcm_s24le');

  const human = await scape(['note', trackId, 'Kick', 'too', 'loud', '--at', '0:01']);
  assert.equal(human.code, 0, human.stderr);
  const notes = await json(['notes', trackId]);
  assert.equal(notes[0].body, 'Kick too loud');
  assert.equal(notes[0].at, 1);
  assert.equal(notes[0].author, 'CLI Tester');

  const share = await scape(['share', 'project', projectId, '--password', 'hunter22', '--expires', '7d', '--downloads']);
  assert.equal(share.code, 0, share.stderr);
  const url = share.stdout.trim();
  assert.match(url, new RegExp(`^${base}/s/[A-Za-z0-9_-]+$`));
  const locked = await fetch(`${base}/api/s/${url.split('/s/')[1]}`);
  assert.equal(locked.status, 401, 'password protected');
  const links = await json(['links']);
  assert.equal(links[0].url, url);
  assert.equal(links[0].hasPassword, true);
  assert.equal(links[0].allowDownload, true);

  const zip = join(dir, 'out.zip');
  const ex = await scape(['export', projectId, zip]);
  assert.equal(ex.code, 0, ex.stderr);
  assert.ok(existsSync(zip) && statSync(zip).size > 1000);

  const analytics = await json(['analytics', '--days', '7']);
  assert.equal(analytics.totalPlays, 0);

  // MCP session over stdio.
  const mcp = spawn(process.execPath, [bin, 'mcp'], { env });
  const responses = new Map();
  let buf = '';
  mcp.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (line.trim()) { const m = JSON.parse(line); responses.set(m.id, m); }
    }
  });
  const call = async (id, method, params) => {
    mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    for (let i = 0; i < 100 && !responses.has(id); i++) await new Promise((r) => setTimeout(r, 50));
    return responses.get(id);
  };
  const init = await call(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.equal(init.result.serverInfo.name, 'scape');
  mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  const list = await call(2, 'tools/list', {});
  assert.equal(list.result.tools.length, TOOLS.length);
  assert.equal(list.result.tools.find((x) => x.name === 'add_note').annotations.readOnlyHint, false);
  const res = await call(3, 'tools/call', { name: 'list_projects', arguments: {} });
  assert.equal(res.result.isError, false);
  assert.equal(JSON.parse(res.result.content[0].text)[0].title, 'Midnight EP');
  const noteRes = await call(4, 'tools/call', { name: 'add_note', arguments: { trackId, body: 'From an agent', at: 0.5 } });
  assert.equal(noteRes.result.isError, false);
  const missing = await call(5, 'tools/call', { name: 'get_track', arguments: { trackId: '00000000-0000-4000-8000-000000000000' } });
  assert.equal(missing.result.isError, true);
  const unknown = await call(6, 'nope', {});
  assert.equal(unknown.error.code, -32601);
  mcp.stdin.end();
  await new Promise((r) => mcp.on('close', r));
  assert.equal((await json(['notes', trackId])).length, 2);

  const out = await scape(['logout']);
  assert.equal(out.code, 0);
  assert.equal(existsSync(join(dir, 'config.json')), false);
});
