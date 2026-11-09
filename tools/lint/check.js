#!/usr/bin/env node
// Dependency-free lint over tracked source (STATION checklist §9).
// Prints `file:line rule message` per finding; exits 1 on any finding.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  .split('\n')
  .filter(Boolean);

const TEXT = /\.(c|m)?(j|t)sx?$|\.css$|\.html$|\.json$|\.md$/;
const HAND_SITE = (f) => f === 'public/assets/site.css' || f === 'public/index.html';
const inScope = (f) => (/^(apps\/[^/]+\/src\/|packages\/[^/]+\/src\/|tools\/)/.test(f) || HAND_SITE(f)) && TEXT.test(f);
const LOG_ALLOWED = (f) => f === 'apps/server/src/index.ts' || f === 'apps/server/src/seed.ts' || f.startsWith('apps/cli/') || f.startsWith('tools/');
const COLOUR_SCOPE = (f) => (/^apps\/web\/src\/.*\.(css|tsx|ts)$/.test(f) && f !== 'apps/web/src/styles/tokens.css') || HAND_SITE(f);
const isTest = (f) => /(\.test\.|\/test\/|\/tests\/)/.test(f);

// Built at runtime so this file does not flag itself.
const MARKERS = new RegExp(`\\b(${['TO' + 'DO', 'FIX' + 'ME', 'X' + 'XX'].join('|')})\\b`);
const HEX = /(?<![\w&/#$-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/;
const FUNC = /(?<![\w-])(rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(/;

const findings = [];
const report = (f, line, rule, msg) => findings.push(`${f}:${line} ${rule} ${msg}`);

for (const f of files.filter(inScope)) {
  let text;
  try { text = readFileSync(join(root, f), 'utf8'); } catch { continue; }
  if (text.length && !text.endsWith('\n')) report(f, text.split('\n').length, 'eof-newline', 'file must end with a newline');
  const lines = text.split('\n');
  lines.forEach((ln, i) => {
    const n = i + 1;
    if (/[ \t]+$/.test(ln)) report(f, n, 'trailing-space', 'trailing whitespace');
    if (/\bdebugger\s*;?/.test(ln) && /^\s*debugger\b/.test(ln)) report(f, n, 'no-debugger', 'remove debugger statement');
    if (/\bconsole\.log\(/.test(ln) && !LOG_ALLOWED(f)) report(f, n, 'no-console-log', 'use console.warn/error, or remove');
    if (MARKERS.test(ln) && !f.endsWith('.md') && !f.endsWith('.json')) report(f, n, 'no-marker', `resolve the ${MARKERS.exec(ln)[1]} or file an issue`);
    if (isTest(f) && /\.(only)\(/.test(ln)) report(f, n, 'no-only', 'focused test (.only) left in');
    if (COLOUR_SCOPE(f) && !ln.includes('lint-allow-colour')) {
      const hex = HEX.exec(ln);
      const fn = FUNC.exec(ln);
      if (hex) report(f, n, 'no-raw-colour', `raw colour ${hex[0]}; use a design token`);
      else if (fn) report(f, n, 'no-raw-colour', `raw colour ${fn[1]}(); use a design token`);
    }
  });
}

if (findings.length) {
  for (const x of findings) console.error(x);
  console.error(`lint: ${findings.length} finding${findings.length === 1 ? '' : 's'}`);
  process.exit(1);
}
console.log(`lint: OK (${files.filter(inScope).length} files)`);
