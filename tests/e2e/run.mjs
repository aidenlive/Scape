#!/usr/bin/env node
// Browser checks (STATION checklist §9 `make e2e`, `make shots`).
//
// Starts the BUILT server (apps/server/dist) with the BUILT web app
// (apps/web/dist) on a free port and a temporary data directory, seeds the
// documented development accounts, generates test audio with ffmpeg, then
// drives Chrome through the main flows and the Station / Neue layout checks
// at 1440×900 and 390×844 in dark and light.
//
//   node tests/e2e/run.mjs            run the checks
//   node tests/e2e/run.mjs --shots    also write docs/screenshot.png and docs/screenshots/*.png
//   node tests/e2e/run.mjs --keep     leave the server running and print its URL
//
// Chrome: $SCAPE_CHROME, else Playwright's bundled Chromium, else /usr/bin/google-chrome.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOTS = process.argv.includes('--shots');
const KEEP = process.argv.includes('--keep');
const ADMIN = { email: 'admin@scape.station.center', password: 'demo-placeholder-password' };

const serverDist = join(root, 'apps/server/dist/index.js');
const webDist = join(root, 'apps/web/dist/index.html');
for (const [p, what] of [[serverDist, 'server'], [webDist, 'web app']]) {
  if (!existsSync(p)) {
    console.error(`FAIL precondition: the ${what} is not built (${p} missing). Run \`pnpm build\` first.`);
    process.exit(1);
  }
}

const failures = [];
const errors = [];
let current = '';
const step = async (name, fn) => {
  current = name;
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`FAIL ${name}: ${String(e.message ?? e).split('\n')[0]}`);
  }
};

// ------------------------------------------------------------------ stack
const freePort = () => new Promise((resolve, reject) => {
  const s = createServer();
  s.unref();
  s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

const dataDir = mkdtempSync(join(tmpdir(), 'scape-e2e-'));
const audioDir = join(dataDir, 'audio-fixtures');
mkdirSync(audioDir);
const port = await freePort();
const BASE = `http://127.0.0.1:${port}`;
const env = {
  ...process.env,
  NODE_ENV: 'test',
  PORT: String(port),
  SCAPE_HOST: '127.0.0.1',
  SCAPE_DATA_DIR: join(dataDir, 'data'),
  SCAPE_SECRET: randomBytes(32).toString('hex'),
  SCAPE_STEMS: 'off',
  SCAPE_WEB_DIR: join(root, 'apps/web/dist'),
  SCAPE_LOG_LEVEL: 'warn',
};

// Seed with the server's own TypeScript sources (tsx is a server devDependency).
try {
  const out = execFileSync(process.execPath, ['--no-warnings', '--import', 'tsx', 'src/seed.ts'], { cwd: join(root, 'apps/server'), env, encoding: 'utf8' });
  console.log(`ok   seed (${out.split('\n').filter((l) => l.includes('created')).length} records created)`);
} catch (e) {
  console.error(`FAIL seed: ${e.stderr || e.message}`);
  process.exit(1);
}

const server = spawn(process.execPath, ['--no-warnings', serverDist], { env, stdio: ['ignore', 'pipe', 'pipe'] });
let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d; });
server.stderr.on('data', (d) => { serverLog += d; });
const stopServer = () => { if (!server.killed) server.kill('SIGTERM'); };
process.on('exit', () => { if (!KEEP) { stopServer(); rmSync(dataDir, { recursive: true, force: true }); } });

for (let i = 0; ; i++) {
  try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* starting */ }
  if (i > 100 || server.exitCode !== null) { console.error(`FAIL server did not start:\n${serverLog}`); process.exit(1); }
  await new Promise((r) => setTimeout(r, 150));
}
console.log(`ok   server on ${BASE}`);

// Test audio: a 24-bit WAV, a FLAC "v2" of the same song, and an AIFF.
const ffmpeg = (args, out) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args, join(audioDir, out)]);
try {
  ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=220:duration=20', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=20', '-filter_complex', '[0][1]amix=inputs=2,volume=2,afade=t=in:d=3,afade=t=out:st=15:d=5', '-ac', '2', '-c:a', 'pcm_s24le', '-ar', '48000'], 'Night Drive v1.wav');
  ffmpeg(['-i', join(audioDir, 'Night Drive v1.wav'), '-c:a', 'flac'], 'Night Drive v2.flac');
  ffmpeg(['-f', 'lavfi', '-i', 'anoisesrc=d=12:c=pink:a=0.3', '-ac', '2', '-c:a', 'pcm_s16be'], 'Glass Hours.aiff');
} catch (e) {
  console.error(`FAIL ffmpeg is needed to generate test audio: ${e.message}`);
  process.exit(1);
}
const fixture = (n) => join(audioDir, n);

// ---------------------------------------------------------------- browser
function chromePath() {
  if (process.env.SCAPE_CHROME) return process.env.SCAPE_CHROME;
  try { const p = chromium.executablePath(); if (existsSync(p)) return p; } catch { /* not installed */ }
  if (existsSync('/usr/bin/google-chrome')) return '/usr/bin/google-chrome';
  return undefined;
}
const browser = await chromium.launch({
  executablePath: chromePath(),
  args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
});
const watch = (page, who) => {
  page.on('pageerror', (e) => errors.push(`${who} pageerror (${current}): ${e.message}`));
  page.on('console', (m) => {
    // Network failures are expected while the offline step has the network cut.
    if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED/.test(m.text())) errors.push(`${who} console (${current}): ${m.text()}`);
  });
};

const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
const page = await desktop.newPage();
watch(page, 'app');

async function signIn(p) {
  await p.goto(BASE);
  await p.getByLabel('Email').fill(ADMIN.email);
  await p.getByLabel('Password').fill(ADMIN.password);
  await p.getByRole('button', { name: 'Sign in', exact: true }).click();
  await p.locator('.sidebar').waitFor({ timeout: 15000 });
}

await step('sign in as seeded admin', async () => {
  await signIn(page);
  await page.getByText('Seed Sessions').first().waitFor({ timeout: 10000 });
});

await step('upload WAV + AIFF creates a project', async () => {
  await page.setInputFiles('#global-upload', [fixture('Night Drive v1.wav'), fixture('Glass Hours.aiff')]);
  await page.waitForURL(/\/project\//, { timeout: 15000 });
  await page.getByRole('link', { name: 'Night Drive' }).first().waitFor();
  await page.waitForFunction(() => !document.body.innerText.includes('Uploading'), null, { timeout: 45000 });
});
const projectUrl = page.url();

await step('matching filename becomes a new version', async () => {
  await page.setInputFiles('#global-upload', [fixture('Night Drive v2.flac')]);
  await page.waitForFunction(() => /2 versions/.test(document.querySelector('.tracklist')?.textContent ?? ''), null, { timeout: 15000 });
  await page.waitForFunction(() => !document.body.innerText.includes('Uploading'), null, { timeout: 45000 });
});

await step('track page plays', async () => {
  await page.getByRole('link', { name: 'Night Drive' }).first().click();
  await page.waitForURL(/\/track\//);
  await page.getByRole('button', { name: 'Play', exact: true }).first().click();
  await page.waitForFunction(() => {
    const t = document.querySelector('.playerbar .time')?.textContent;
    return t && t !== '0:00';
  }, null, { timeout: 15000 });
});
const trackUrl = page.url();

await step('pitch shift', async () => {
  await page.getByRole('button', { name: 'Increase Pitch' }).click();
  await page.getByRole('button', { name: 'Increase Pitch' }).click();
  await page.waitForFunction(() => /\+2 st/.test(document.querySelector('.playerbar')?.textContent ?? ''), null, { timeout: 5000 });
});

await step('timestamped note', async () => {
  await page.getByLabel('Note text').fill('Kick is too loud here');
  await page.keyboard.press('Enter');
  await page.locator('.note p', { hasText: 'Kick is too loud here' }).waitFor();
});

await step('now playing + visualizer', async () => {
  await page.getByRole('button', { name: /open now playing/i }).click();
  await page.getByRole('dialog', { name: 'Now playing' }).waitFor();
  await page.keyboard.press('v');
  await page.waitForTimeout(800);
  await page.keyboard.press('Escape');
});

let shareUrl = '';
await step('create share link', async () => {
  await page.getByRole('button', { name: 'Share' }).first().click();
  await page.getByRole('button', { name: /create link/i }).click();
  const input = page.getByRole('textbox', { name: 'Share link', exact: true });
  await input.waitFor();
  shareUrl = await input.inputValue();
  if (!/\/s\//.test(shareUrl)) throw new Error(`unexpected share URL ${shareUrl}`);
  await page.keyboard.press('Escape');
});

await step('guest plays the share link on a phone', async () => {
  const guest = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light', isMobile: true, hasTouch: true });
  const g = await guest.newPage();
  watch(g, 'guest');
  await g.goto(shareUrl.replace(/^https?:\/\/[^/]+/, BASE));
  await g.getByRole('heading', { name: 'Night Drive' }).waitFor();
  await g.getByRole('button', { name: 'Play', exact: true }).click();
  await g.waitForTimeout(6500);
  if (SHOTS) await g.screenshot({ path: shot('screenshots/share-mobile-light.png'), fullPage: true });
  await guest.close();
});

await step('owner is notified of the listen', async () => {
  await page.goto(`${BASE}/activity`);
  await page.getByText(/listening to “Night Drive”/).waitFor({ timeout: 20000 });
});

await step('search palette finds a track', async () => {
  await page.goto(`${BASE}/`);
  await page.locator('.sidebar').waitFor();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('glass');
  await page.getByRole('option', { name: /Glass Hours/ }).first().waitFor({ timeout: 5000 });
  await page.keyboard.press('Escape');
});

await step('offline: library still renders from local data', async () => {
  await page.goto(`${BASE}/library`);
  await page.getByText('Seed Sessions').first().waitFor();
  await desktop.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await page.goto(`${BASE}/library`).catch(() => {});
  await page.getByText('Seed Sessions').first().waitFor({ timeout: 10000 });
  await desktop.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
});

// ------------------------------------------------- Station / Neue layout checks
/** Runs in the page: returns a list of human-readable violations. */
function layoutViolations({ narrow }) {
  const out = [];
  const visible = (el) => {
    if (el.closest('.sr-only, [hidden], [aria-hidden="true"]')) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0;
  };
  const name = (el) => (el.getAttribute('aria-label') || el.textContent || el.className || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40);
  const doc = document.documentElement;
  if (doc.scrollWidth > innerWidth + 1) out.push(`horizontal overflow: page is ${doc.scrollWidth}px wide in a ${innerWidth}px viewport`);
  for (const el of document.querySelectorAll('.icon-btn, .play-btn, .dock-btn')) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (Math.abs(r.width - r.height) > 1) out.push(`icon control not a circle: "${name(el)}" is ${Math.round(r.width)}×${Math.round(r.height)}`);
  }
  const interactive = 'a[href], button, input:not([type="hidden"]), select, textarea, [role="slider"], [role="tab"], [role="switch"], [role="option"], [role="menuitem"]';
  for (const el of document.querySelectorAll(interactive)) {
    if (!visible(el)) continue;
    // A visually hidden native input inside a custom control is measured by its control.
    const target = el.matches('.switch input') ? el.parentElement : el;
    const r = target.getBoundingClientRect();
    if (r.width < 30 || r.height < 30) out.push(`hit area ${Math.round(r.width)}×${Math.round(r.height)} < 30px: ${el.tagName.toLowerCase()} "${name(el)}"`);
  }
  if (narrow) {
    const dock = [...document.querySelectorAll('.dock .dock-btn')].filter(visible).length;
    if (dock !== 2) out.push(`narrow dock shows ${dock} buttons, expected exactly 2`);
  }
  return out;
}

const LAYOUT_PAGES = [['home', '/'], ['project', null], ['track', null], ['settings', '/settings']];
for (const theme of ['dark', 'light']) {
  for (const [w, h, narrow] of [[1440, 900, false], [390, 844, true]]) {
    const label = `${w}×${h} ${theme}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, isMobile: narrow, hasTouch: narrow, storageState: await desktop.storageState() });
    const p = await ctx.newPage();
    watch(p, label);
    for (const [pageName, path] of LAYOUT_PAGES) {
      const url = path ? BASE + path : pageName === 'project' ? projectUrl.replace(/^https?:\/\/[^/]+/, BASE) : trackUrl.replace(/^https?:\/\/[^/]+/, BASE);
      await step(`layout ${pageName} ${label}`, async () => {
        await p.goto(url);
        await p.locator('.main').waitFor({ timeout: 15000 });
        await p.waitForTimeout(600);
        const v = await p.evaluate(layoutViolations, { narrow });
        if (v.length) throw new Error(`${v.length} violation${v.length > 1 ? 's' : ''}: ${[...new Set(v)].join(' | ')}`);
      });
    }
    await ctx.close();
  }
}

await step('reduced motion leaves no running entrance animation', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', storageState: await desktop.storageState() });
  const p = await ctx.newPage();
  watch(p, 'reduced-motion');
  await p.goto(`${BASE}/library`);
  await p.locator('.enter').first().waitFor({ timeout: 15000 });
  await p.waitForTimeout(100);
  const running = await p.evaluate(() => document.getAnimations()
    .filter((a) => a.playState === 'running' && a.effect?.target instanceof Element && a.effect.target.closest('.enter'))
    .map((a) => a.animationName ?? a.id ?? 'animation'));
  await ctx.close();
  if (running.length) throw new Error(`still animating: ${running.join(', ')}`);
});

// ----------------------------------------------------------------- shots
function shot(rel) {
  const p = join(root, 'docs', rel);
  mkdirSync(dirname(p), { recursive: true });
  return p;
}

if (SHOTS) {
  await step('screenshots', async () => {
    // Home with something playing so the player bar shows.
    await page.goto(trackUrl.replace(/^https?:\/\/[^/]+/, BASE));
    await page.getByRole('button', { name: /^(Play|Pause)$/ }).first().waitFor();
    if (!(await page.evaluate(() => /Pause/.test(document.querySelector('.playerbar .play-btn')?.getAttribute('aria-label') ?? '')))) {
      await page.getByRole('button', { name: 'Play', exact: true }).first().click();
    }
    await page.getByRole('link', { name: 'Home', exact: true }).click();
    await page.locator('.playerbar').waitFor();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: shot('screenshot.png') });
    await page.screenshot({ path: shot('screenshots/home-dark.png') });

    const light = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', storageState: await desktop.storageState() });
    const lp = await light.newPage();
    await lp.goto(trackUrl.replace(/^https?:\/\/[^/]+/, BASE));
    await lp.locator('.track-stage').waitFor();
    await lp.waitForTimeout(1000);
    await lp.screenshot({ path: shot('screenshots/track-light.png') });
    await light.close();

    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true, storageState: await desktop.storageState() });
    const mp = await mobile.newPage();
    await mp.goto(projectUrl.replace(/^https?:\/\/[^/]+/, BASE));
    await mp.locator('.tracklist').waitFor();
    await mp.waitForTimeout(1000);
    await mp.screenshot({ path: shot('screenshots/mobile-dark.png') });
    await mobile.close();
  });
}

await browser.close();

if (errors.length) {
  failures.push('page errors');
  console.log('FAIL page errors:');
  for (const e of [...new Set(errors)]) console.log(`     ${e}`);
}

if (KEEP) {
  console.log(`\nServer left running at ${BASE} (data: ${dataDir}). Sign in as ${ADMIN.email} / ${ADMIN.password}. Ctrl-C to stop.`);
  process.on('SIGINT', () => { stopServer(); rmSync(dataDir, { recursive: true, force: true }); process.exit(failures.length ? 1 : 0); });
} else {
  stopServer();
  console.log(failures.length ? `\ne2e: ${failures.length} failed` : '\ne2e: all checks passed');
  process.exit(failures.length ? 1 : 0);
}
