// CLI commands. COMMANDS is imported by the docs generator; `run` executes argv.
import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Client, CliError, VERSION, clearConfig, configPath, formatTime, parseExpiry, parseTime, readConfig, writeConfig } from './client.mjs';
import * as ops from './ops.mjs';

export const COMMANDS = [
  { usage: 'scape login <server> <email>', summary: 'Sign in and save the server address and token. The password comes from SCAPE_PASSWORD or a hidden prompt.' },
  { usage: 'scape logout', summary: 'Sign out on the server and delete the saved token.' },
  { usage: 'scape whoami', summary: 'Show the signed-in account and server.' },
  { usage: 'scape projects', summary: 'List projects, newest first.' },
  { usage: 'scape tracks [projectId]', summary: 'List tracks in a project, or across the library.' },
  { usage: 'scape track <trackId>', summary: 'Show a track’s versions and the current version.' },
  { usage: 'scape notes <trackId>', summary: 'List a track’s timestamped notes.' },
  { usage: 'scape note <trackId> <text> [--at m:ss] [--version id]', summary: 'Add a note, optionally at a time and on a version.' },
  { usage: 'scape upload <file...> [--project id | --new-project title]', summary: 'Upload audio. Files whose names match an existing track become new versions.' },
  { usage: 'scape share <project|track|collection> <id> [--password p] [--expires 7d|YYYY-MM-DD] [--downloads] [--no-comments] [--versions] [--max-plays n] [--title t]', summary: 'Create a share link and print its URL.' },
  { usage: 'scape links', summary: 'List share links with URL, permissions and plays.' },
  { usage: 'scape analytics [--project id | --track id] [--days n]', summary: 'Show plays, listeners and completion.' },
  { usage: 'scape export <projectId> [out.zip] [--all-versions] [--stems]', summary: 'Download a project as a ZIP of originals and notes.' },
  { usage: 'scape stems <versionId> [--model htdemucs|htdemucs_ft|htdemucs_6s|mdx_extra] [--two-stems vocals]', summary: 'Queue AI stem separation for a version.' },
  { usage: 'scape mcp', summary: 'Run the MCP server on stdio for AI agents.' },
  { usage: 'scape help', summary: 'Show this list.' },
  { usage: 'scape --version', summary: 'Print the version.' },
];

const BOOL = new Set(['json', 'downloads', 'no-comments', 'versions', 'all-versions', 'stems', 'help', 'version']);

/** @param {string[]} argv */
export function parseArgs(argv) {
  const pos = [];
  /** @type {Record<string, string|boolean>} */
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { pos.push(...argv.slice(i + 1)); break; }
    if (a.startsWith('--')) {
      const [k, inline] = a.slice(2).split(/=(.*)/s);
      if (BOOL.has(k)) flags[k] = true;
      else if (inline !== undefined) flags[k] = inline;
      else {
        const v = argv[++i];
        if (v === undefined) throw new CliError(`--${k} needs a value.`, 2);
        flags[k] = v;
      }
    } else if (a === '-h') flags.help = true;
    else pos.push(a);
  }
  return { pos, flags };
}

const need = (v, what) => { if (!v) throw new CliError(`Missing ${what}. Run \`scape help\`.`, 2); return v; };

/** Print aligned rows. @param {string[][]} rows */
function table(rows) {
  if (!rows.length) return;
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i] ?? '').length)));
  for (const r of rows) console.log(r.map((c, i) => (i === r.length - 1 ? String(c ?? '') : String(c ?? '').padEnd(widths[i]))).join('  ').trimEnd());
}

const date = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : '—');

async function promptHidden(question) {
  if (!process.stdin.isTTY) throw new CliError('Set SCAPE_PASSWORD or run in a terminal to enter the password.', 2);
  process.stdout.write(question);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding('utf8');
  return new Promise((resolve, reject) => {
    let value = '';
    const onData = (ch) => {
      if (ch === '\r' || ch === '\n' || ch === '\u0004') { done(); resolve(value); }
      else if (ch === '\u0003') { done(); reject(new CliError('Canceled.', 1)); }
      else if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
      else value += ch;
    };
    const done = () => { process.stdin.setRawMode(false); process.stdin.pause(); process.stdin.off('data', onData); process.stdout.write('\n'); };
    process.stdin.on('data', onData);
  });
}

/** @param {string[]} argv */
export async function run(argv) {
  const { pos, flags } = parseArgs(argv);
  const [cmd, ...args] = pos;
  const json = !!flags.json;
  const out = (data, human) => { if (json) console.log(JSON.stringify(data, null, 2)); else human(data); };
  const client = () => new Client(readConfig());

  if (flags.version || cmd === 'version') { console.log(VERSION); return; }
  if (!cmd || cmd === 'help' || flags.help) {
    console.log(`Scape ${VERSION} — manage a Scape library from the terminal.\n`);
    for (const c of COMMANDS) console.log(`  ${c.usage}\n      ${c.summary}`);
    console.log(`\nAdd --json to any command for machine-readable output. Config: ${configPath()}`);
    return;
  }

  switch (cmd) {
    case 'login': {
      const server = need(args[0], 'server address').replace(/\/+$/, '');
      const email = need(args[1], 'email');
      const password = process.env.SCAPE_PASSWORD ?? (await promptHidden('Password: '));
      const c = new Client({ server });
      const r = await c.post('/api/auth/login', { email, password, device: `scape-cli on ${process.platform}` }, { auth: false });
      writeConfig({ server, token: r.token, email: r.user.email });
      out({ server, user: r.user }, () => console.log(`Signed in to ${server} as ${r.user.name} <${r.user.email}>.`));
      return;
    }
    case 'logout': {
      const cfg = readConfig();
      if (cfg.server && cfg.token) await new Client(cfg).post('/api/auth/logout').catch(() => {});
      clearConfig();
      out({ ok: true }, () => console.log('Signed out.'));
      return;
    }
    case 'whoami': {
      const c = client();
      const r = await c.get('/api/me');
      out({ server: c.server, user: r.user }, (d) => console.log(`${d.user.name} <${d.user.email}>${d.user.isAdmin ? ' (admin)' : ''} on ${d.server}`));
      return;
    }
    case 'projects': {
      const r = await ops.listProjects(client());
      out(r, (rows) => {
        if (!rows.length) return console.log('No projects yet. Upload with `scape upload <file>`.');
        table([['ID', 'TITLE', 'ARTIST', 'TRACKS', 'UPDATED'], ...rows.map((p) => [p.id, p.title, p.artist || '—', String(p.tracks), date(p.updatedAt)])]);
      });
      return;
    }
    case 'tracks': {
      const r = await ops.listTracks(client(), args[0]);
      out(r, (rows) => {
        if (!rows.length) return console.log('No tracks.');
        table([['ID', 'TITLE', 'PROJECT', 'VERSION', 'LENGTH'], ...rows.map((t) => [t.id, t.title, t.project ?? '—', t.currentVersion?.label ?? '—', t.currentVersion ? formatTime(t.currentVersion.duration) : '—'])]);
      });
      return;
    }
    case 'track': {
      const r = await ops.getTrack(client(), need(args[0], 'track id'));
      out(r, (t) => {
        console.log(`${t.title} — ${t.project ?? ''}`);
        console.log(`${t.notes.open} open notes of ${t.notes.total}${t.bpm ? ` · ${t.bpm} BPM` : ''}${t.key ? ` · ${t.key}` : ''}\n`);
        table([['', 'VERSION', 'ID', 'LENGTH', 'FORMAT', 'FILE'], ...t.versionList.map((v) => [v.current ? '*' : '', v.label, v.id, formatTime(v.audio?.duration ?? 0), [v.audio?.codec, v.audio?.sampleRate ? `${v.audio.sampleRate / 1000} kHz` : null, v.audio?.bitDepth ? `${v.audio.bitDepth}-bit` : null].filter(Boolean).join(' ') || '—', v.uploaded ? v.filename : `${v.filename} (uploading)`])]);
      });
      return;
    }
    case 'notes': {
      const r = await ops.listNotes(client(), need(args[0], 'track id'));
      out(r, (rows) => {
        if (!rows.length) return console.log('No notes.');
        for (const n of rows) console.log(`${n.at === null ? '  —  ' : formatTime(n.at).padStart(5)}  ${n.author}: ${n.body}${n.resolved ? '  (resolved)' : ''}`);
      });
      return;
    }
    case 'note': {
      const trackId = need(args[0], 'track id');
      const body = need(args.slice(1).join(' '), 'note text');
      let at = null;
      if (flags.at !== undefined) {
        at = parseTime(String(flags.at));
        if (at === null) throw new CliError(`Cannot read time "${flags.at}". Use m:ss or seconds.`, 2);
      }
      const r = await ops.addNote(client(), { trackId, body, at, versionId: flags.version ? String(flags.version) : null });
      out(r, (n) => console.log(`Added note${n.at !== null ? ` at ${formatTime(n.at)}` : ''}.`));
      return;
    }
    case 'upload': {
      if (flags.project && flags['new-project']) throw new CliError('Use --project or --new-project, not both.', 2);
      const tty = process.stderr.isTTY && !json;
      const r = await ops.upload(client(), args, {
        projectId: flags.project ? String(flags.project) : undefined,
        newProjectTitle: flags['new-project'] ? String(flags['new-project']) : undefined,
        onProgress: tty ? (f, l, t) => process.stderr.write(`\r${f}: ${Math.round((l / t) * 100)}%   `) : undefined,
      });
      if (tty) process.stderr.write('\n');
      out(r, (d) => {
        console.log(`Project ${d.projectId}`);
        table(d.uploads.map((u) => [u.file, '→', `${u.track} ${u.label}`, u.duration ? formatTime(u.duration) : '']));
      });
      return;
    }
    case 'share': {
      const targetType = need(args[0], 'target type (project, track or collection)');
      const targetId = need(args[1], 'target id');
      const r = await ops.createShare(client(), {
        targetType: /** @type {any} */ (targetType), targetId,
        title: flags.title ? String(flags.title) : undefined,
        password: flags.password ? String(flags.password) : undefined,
        expiresAt: flags.expires ? parseExpiry(String(flags.expires)) : undefined,
        allowDownload: flags.downloads ? true : undefined,
        allowComments: flags['no-comments'] ? false : undefined,
        showVersions: flags.versions ? true : undefined,
        maxPlays: flags['max-plays'] ? Number(flags['max-plays']) : undefined,
      });
      out(r, (l) => console.log(l.url));
      return;
    }
    case 'links': {
      const r = await ops.listLinks(client());
      out(r, (rows) => {
        if (!rows.length) return console.log('No share links.');
        table([['TITLE', 'URL', 'PLAYS', 'STATE'], ...rows.map((l) => [l.title, l.url, String(l.playCount), l.revoked ? 'off' : l.expiresAt && l.expiresAt < Date.now() ? 'expired' : `active${l.hasPassword ? ', password' : ''}${l.allowDownload ? ', downloads' : ''}`])]);
      });
      return;
    }
    case 'analytics': {
      const r = await ops.analytics(client(), { projectId: flags.project ? String(flags.project) : undefined, trackId: flags.track ? String(flags.track) : undefined, days: flags.days ? Number(flags.days) : 30 });
      out(r, (a) => {
        console.log(`${a.totalPlays} plays · ${a.uniqueListeners} listeners · ${Math.round(a.completionRate * 100)}% to the end · ${a.downloads} downloads`);
        if (a.byTrack.length) { console.log(''); table([['TRACK', 'PLAYS', 'LISTENERS', 'AVG HEARD'], ...a.byTrack.map((t) => [t.title, String(t.plays), String(t.listeners), `${Math.round(t.avgPercent * 100)}%`])]); }
      });
      return;
    }
    case 'export': {
      const c = client();
      const projectId = need(args[0], 'project id');
      const { url } = await ops.exportUrl(c, { projectId, allVersions: !!flags['all-versions'], includeStems: !!flags.stems });
      const res = await fetch(url, { headers: { 'x-scape-client': 'scape-cli/1.0' } });
      if (!res.ok || !res.body) throw new CliError(`Export failed: ${res.status}`);
      const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? `${projectId}.zip`;
      const file = args[1] ?? name;
      await pipeline(Readable.fromWeb(/** @type {any} */ (res.body)), createWriteStream(file));
      out({ file }, () => console.log(`Saved ${file}`));
      return;
    }
    case 'stems': {
      const r = await ops.stems(client(), { versionId: need(args[0], 'version id'), model: flags.model ? String(flags.model) : undefined, twoStems: flags['two-stems'] ? String(flags['two-stems']) : null });
      out(r, (j) => console.log(`Stem job ${j.id} is ${j.status} (${j.model}${j.twoStems ? `, ${j.twoStems} / no_${j.twoStems}` : ''}).`));
      return;
    }
    case 'mcp': {
      const { startMcp } = await import('./mcp.mjs');
      await startMcp();
      return;
    }
    default:
      throw new CliError(`Unknown command "${cmd}". Run \`scape help\`.`, 2);
  }
}
