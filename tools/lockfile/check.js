#!/usr/bin/env node
// Lockfile platform check (STATION checklist §9).
// Fails when pnpm-lock.yaml is missing, has no lockfileVersion, has lost the
// cross-platform optional binaries of a native-binary package, or (with
// --base <ref>) looks regenerated from scratch rather than edited.
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lockPath = join(root, 'pnpm-lock.yaml');
const failures = [];
const fail = (msg) => failures.push(msg);

// Packages that ship per-platform binaries as optional dependencies.
const PLATFORM_SETS = {
  esbuild: { scope: '@esbuild/', need: ['linux-x64', 'linux-arm64', 'darwin-x64', 'darwin-arm64', 'win32-x64'] },
  rollup: { scope: '@rollup/rollup-', need: ['linux-x64-gnu', 'darwin-arm64', 'darwin-x64', 'win32-x64-msvc'] },
};

if (!existsSync(lockPath)) {
  fail('pnpm-lock.yaml missing');
} else {
  const lock = readFileSync(lockPath, 'utf8');
  if (!/^lockfileVersion:\s*'?[\d.]+'?/m.test(lock)) fail('pnpm-lock.yaml lockfile-version missing lockfileVersion');
  for (const [pkg, set] of Object.entries(PLATFORM_SETS)) {
    // Is the package in use at all? Match a package key like `esbuild@0.25.10:` or `rollup@4.x:`.
    const inUse = new RegExp(`^\\s+'?${pkg.replace('/', '\\/')}@[\\d]`, 'm').test(lock);
    if (!inUse) continue;
    for (const p of set.need) {
      const name = `${set.scope}${p}`;
      if (!lock.includes(`'${name}@`) && !lock.includes(`${name}@`)) {
        fail(`pnpm-lock.yaml platform-binary ${pkg} is missing ${name} (lockfile was regenerated on one platform?)`);
      }
    }
  }

  const baseIdx = process.argv.indexOf('--base');
  if (baseIdx !== -1) {
    const base = process.argv[baseIdx + 1];
    if (!base) fail('--base needs a git ref');
    else {
      try {
        const out = execFileSync('git', ['diff', '--numstat', base, '--', 'pnpm-lock.yaml'], { cwd: root, encoding: 'utf8' }).trim();
        if (out) {
          const [add, del] = out.split(/\s+/).map(Number);
          if (del > add * 2 && del > 50) fail(`pnpm-lock.yaml regenerated ${del} lines deleted vs ${add} added since ${base}; edit the lockfile, don't regenerate it`);
        }
      } catch (e) {
        fail(`pnpm-lock.yaml git-diff could not diff against ${base}: ${e.message.split('\n')[0]}`);
      }
    }
  }
}

if (failures.length) {
  for (const f of failures) console.error(f);
  process.exit(1);
}
console.log('lockfile: OK (lockfileVersion present, cross-platform binaries listed)');
