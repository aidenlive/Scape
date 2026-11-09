#!/usr/bin/env node
// Version check (STATION checklist §2): one version everywhere.
// CHANGELOG top entry = station.json = every workspace package.json and its
// internal pins = OpenAPI info.version = Tauri config = Cargo.toml = server.
// With --tag, the latest git tag must be v<version>.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const rel = (p) => relative(root, p) || '.';
const failures = [];
const found = []; // [source, version]

function read(path, what) {
  if (!existsSync(path)) { failures.push(`${rel(path)} missing (${what})`); return null; }
  return readFileSync(path, 'utf8');
}

// CHANGELOG top entry.
const changelog = read(join(root, 'CHANGELOG.md'), 'needs a top entry with the version');
if (changelog) {
  const m = /^##\s+\[?v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\]?/m.exec(changelog);
  if (m) found.push(['CHANGELOG.md top entry', m[1]]);
  else failures.push('CHANGELOG.md no "## x.y.z" or "## [x.y.z] - date" entry found');
}

// station.json
const station = read(join(root, 'station.json'), 'the Station manifest');
if (station) {
  try { found.push(['station.json', JSON.parse(station).version]); } catch (e) { failures.push(`station.json invalid JSON: ${e.message}`); }
}

// Workspace package.json files and internal pins.
const pkgFiles = [join(root, 'package.json')];
for (const dir of ['packages', 'apps']) {
  const d = join(root, dir);
  if (!existsSync(d)) continue;
  for (const name of readdirSync(d)) {
    const p = join(d, name, 'package.json');
    if (existsSync(p)) pkgFiles.push(p);
  }
}
const pins = [];
for (const p of pkgFiles) {
  const j = JSON.parse(readFileSync(p, 'utf8'));
  found.push([rel(p), j.version]);
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    for (const [dep, spec] of Object.entries(j[field] ?? {})) {
      if (dep.startsWith('@aidenlive/scape-') && !String(spec).startsWith('workspace:')) pins.push([`${rel(p)} ${field}.${dep}`, String(spec).replace(/^[\^~=]/, '')]);
    }
  }
}

// OpenAPI info.version (YAML; read the first `version:` under `info:`).
const openapi = read(join(root, 'api', 'openapi.yaml'), 'the HTTP contract');
if (openapi) {
  const m = /^info:\s*\n((?:[ \t]+.*\n)+)/m.exec(openapi);
  const v = m && /^\s+version:\s*['"]?([^'"\s]+)['"]?/m.exec(m[1]);
  if (v) found.push(['api/openapi.yaml info.version', v[1]]);
  else failures.push('api/openapi.yaml no info.version');
}

// Tauri and Cargo.
const tauri = read(join(root, 'apps/native/src-tauri/tauri.conf.json'), 'the macOS shell config');
if (tauri) found.push(['apps/native/src-tauri/tauri.conf.json', JSON.parse(tauri).version]);
const cargo = read(join(root, 'apps/native/src-tauri/Cargo.toml'), 'the macOS shell crate');
if (cargo) {
  const m = /^\[package\][\s\S]*?^version\s*=\s*"([^"]+)"/m.exec(cargo);
  if (m) found.push(['apps/native/src-tauri/Cargo.toml', m[1]]);
  else failures.push('apps/native/src-tauri/Cargo.toml no [package] version');
}

// Server-reported version.
let serverVersion = null;
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
for (const f of walk(join(root, 'apps/server/src'))) {
  const m = /SERVER_VERSION\s*=\s*['"]([^'"]+)['"]/.exec(readFileSync(f, 'utf8'));
  if (m) { serverVersion = m[1]; found.push([`${rel(f)} SERVER_VERSION`, m[1]]); }
}
if (!serverVersion) failures.push('apps/server/src no SERVER_VERSION constant found');

// Compare. The reference is station.json if present, else CHANGELOG, else the root package.
const ref = found.find(([s]) => s === 'station.json') ?? found.find(([s]) => s === 'CHANGELOG.md top entry') ?? found[0];
if (ref) {
  for (const [source, v] of [...found, ...pins]) {
    if (v !== ref[1]) failures.push(`${source} version ${v} does not match ${ref[0]} (${ref[1]})`);
  }
  if (process.argv.includes('--tag')) {
    let tag = '';
    try { tag = execFileSync('git', ['describe', '--tags', '--abbrev=0'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* no tags */ }
    if (tag !== `v${ref[1]}`) failures.push(`git tag latest is "${tag || 'none'}", expected v${ref[1]}`);
  }
}

if (failures.length) {
  for (const f of failures) console.error(f);
  process.exit(1);
}
console.log(`version: OK (${ref[1]} in ${found.length + pins.length} places${process.argv.includes('--tag') ? ', tag matches' : ''})`);
