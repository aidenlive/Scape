#!/usr/bin/env node
// Development-defaults check (STATION §13). Fails when a default that the code
// or .env.example knows about is missing from docs/guides/dev-logins.md:
//   - every env('NAME') read in apps/server/src/config.ts
//   - every process.env.SCAPE_* read anywhere in tracked source
//   - every key in .env.example
//   - every seeded account email and the seed password in apps/server/src/seed.ts
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DOC = 'docs/guides/dev-logins.md';
const failures = [];

if (!existsSync(join(root, DOC))) {
  console.error(`${DOC} missing`);
  process.exit(1);
}
const doc = readFileSync(join(root, DOC), 'utf8');
const need = new Map(); // value -> where it came from

const config = 'apps/server/src/config.ts';
if (existsSync(join(root, config))) {
  for (const m of readFileSync(join(root, config), 'utf8').matchAll(/env\('([A-Z_][A-Z0-9_]*)'/g)) need.set(m[1], config);
} else failures.push(`${config} missing`);

const tracked = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  .split('\n')
  .filter((f) => /^(apps|packages|tests|tools)\/.*\.(c|m)?(j|t)sx?$/.test(f) && !f.startsWith('tools/logins/'));
for (const f of tracked) {
  let text;
  try { text = readFileSync(join(root, f), 'utf8'); } catch { continue; }
  for (const m of text.matchAll(/process\.env\.(SCAPE_[A-Z0-9_]+)/g)) if (!need.has(m[1])) need.set(m[1], f);
}

if (existsSync(join(root, '.env.example'))) {
  for (const line of readFileSync(join(root, '.env.example'), 'utf8').split('\n')) {
    const m = /^\s*#?\s*([A-Z_][A-Z0-9_]*)=/.exec(line);
    if (m && !need.has(m[1])) need.set(m[1], '.env.example');
  }
} else failures.push('.env.example missing');

const seed = 'apps/server/src/seed.ts';
if (existsSync(join(root, seed))) {
  const text = readFileSync(join(root, seed), 'utf8');
  for (const m of text.matchAll(/['"]([a-z0-9._-]+@[a-z0-9.-]+\.[a-z]+)['"]/g)) need.set(m[1], seed);
  const pw = /SEED_PASSWORD\s*=\s*['"]([^'"]+)['"]/.exec(text);
  if (pw) need.set(pw[1], seed);
  else failures.push(`${seed} has no SEED_PASSWORD constant`);
}

for (const [value, from] of need) {
  if (!doc.includes(value)) failures.push(`${DOC} missing-default ${value} (from ${from})`);
}

if (failures.length) {
  for (const f of failures) console.error(f);
  process.exit(1);
}
console.log(`logins: OK (${need.size} defaults documented in ${DOC})`);
