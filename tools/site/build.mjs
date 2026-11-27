#!/usr/bin/env node
// Builds the public surface (STATION §6) and the root resource page (§7):
//
//   public/index.html          fills the marked regions of the hand-written landing page
//   public/design/index.html   the design kit, rendered from public/design/tokens.json
//   public/system/index.html   the system graph
//   public/docs/**.html        docs/ + AGENTS, ROADMAP, CHANGELOG, SECURITY, CONTRIBUTORS
//   public/docs/api.html       the HTTP API page, from api/openapi.yaml
//   public/docs/openapi.yaml   copy of the contract
//   public/llm.txt             the agent entry point
//   public/assets/             mark, screenshots and self-hosted fonts (copied)
//   index.html                 "Get Scape"
//
// Output is deterministic: dates come from CHANGELOG.md, never the clock.
// `--check` compares instead of writing and fails on drift.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import { Marked } from 'marked';
import YAML from 'yaml';
import { ROOT, CHECK, header, emit, done, read, readJson } from '../lib/gen.mjs';
import { TOOLS } from '../../apps/cli/src/tools.mjs';

const TOOL = 'tools/site/build.mjs';
const S = readJson('station.json');
const changelog = read('CHANGELOG.md');
const RELEASE = new RegExp(`^## \\[${S.version.replace(/\./g, '\\.')}\\] - (\\d{4}-\\d{2}-\\d{2})`, 'm').exec(changelog)?.[1];
if (!RELEASE) fail(`CHANGELOG.md has no "## [${S.version}] - YYYY-MM-DD" entry`);
const YEAR = RELEASE.slice(0, 4);
const LICENSE = S.license;
const REQUIREMENTS = 'Node.js 22.13+, pnpm 10, ffmpeg';
const openapiText = read('api/openapi.yaml');
const API = YAML.parse(openapiText);

function fail(msg) { console.error(`${TOOL}: ${msg}`); process.exit(1); }
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rel = (from, to) => {
  const r = posix.relative(posix.dirname(from), to);
  return r === '' ? posix.basename(to) : r;
};
const exists = (p) => existsSync(resolve(ROOT, p));
const isDir = (p) => exists(p) && statSync(resolve(ROOT, p)).isDirectory();

// ------------------------------------------------------------------ docs map
// Source file → page (under public/docs/), grouped for the sidebar.
const decisions = readdirSync(resolve(ROOT, 'docs/decisions')).filter((f) => /^\d{4}-.*\.md$/.test(f)).sort();
const GROUPS = [
  ['Start', [
    ['docs/README.md', 'index.html'],
    ['docs/guides/local-development.md', 'guides/local-development.html'],
    ['docs/guides/dev-logins.md', 'guides/dev-logins.html'],
  ]],
  ['Guides', [
    ['docs/guides/self-hosting.md', 'guides/self-hosting.html'],
    ['docs/guides/platforms.md', 'guides/platforms.html'],
    ['docs/guides/apple.md', 'guides/apple.html'],
    ['docs/guides/agents.md', 'guides/agents.html'],
    ['docs/guides/qa.md', 'guides/qa.html'],
  ]],
  ['Reference', [
    ['docs/architecture.md', 'architecture.html'],
    ['api/openapi.yaml', 'api.html'],
    ['AGENTS.md', 'project/agents.html'],
  ]],
  ['Decisions', [
    ['docs/decisions/', 'decisions/index.html'],
    ...decisions.map((f) => [`docs/decisions/${f}`, `decisions/${f.replace(/\.md$/, '.html')}`]),
  ]],
  ['Project', [
    ['ROADMAP.md', 'project/roadmap.html'],
    ['CHANGELOG.md', 'project/changelog.html'],
    ['SECURITY.md', 'project/security.html'],
    ['CONTRIBUTORS.md', 'project/contributors.html'],
  ]],
];
for (const [, items] of GROUPS) for (const [src] of items) if (!exists(src)) fail(`docs source missing: ${src}`);

const PAGES = []; // { src, out, group, title }
for (const [group, items] of GROUPS) {
  for (const [src, out] of items) PAGES.push({ src, out: `public/docs/${out}`, group, title: titleOf(src) });
}
const PAGE_BY_SRC = new Map(PAGES.map((p) => [p.src, p]));

function titleOf(src) {
  if (src === 'api/openapi.yaml') return 'HTTP API';
  if (src === 'docs/decisions/') return 'Decisions';
  const h = /^#\s+(.+)$/m.exec(read(src));
  if (!h) fail(`${src} has no first heading`);
  return h[1].replace(/`/g, '').trim();
}

// Everything the site will contain, so links between outputs can be checked.
const SITE = new Set([
  'index.html', 'public/index.html', 'public/llm.txt', 'public/design/index.html', 'public/system/index.html',
  'public/docs/openapi.yaml', 'public/assets/site.css', 'public/assets/mark.svg',
  ...PAGES.map((p) => p.out),
]);

// ------------------------------------------------------------------ shared chrome
const NAV = [
  ['Docs', 'public/docs/index.html'],
  ['Design', 'public/design/index.html'],
  ['System', 'public/system/index.html'],
  ['llm.txt', 'public/llm.txt'],
  ['Get Scape', 'index.html'],
];

function head(page, title, description = S.purpose) {
  const full = title === S.name ? S.name : `${title} · ${S.name}`;
  return [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    `<title>${esc(full)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    `<meta name="generator" content="${TOOL} · ${S.name} ${S.version}">`,
    `<link rel="icon" href="${rel(page, 'public/assets/mark.svg')}" type="image/svg+xml">`,
    `<link rel="stylesheet" href="${rel(page, 'public/design/tokens.css')}">`,
    `<link rel="stylesheet" href="${rel(page, 'public/assets/site.css')}">`,
  ].join('\n');
}

function siteHeader(page, current) {
  const links = NAV.map(([label, to]) => {
    const cur = current === to || (to === 'public/docs/index.html' && current?.startsWith('public/docs/'));
    return `<a href="${rel(page, to)}"${cur ? ' aria-current="page"' : ''}>${esc(label)}</a>`;
  }).join('');
  return `<a class="skip" href="#main">Skip to content</a>
<header class="site-header"><div class="wrap">
<a class="brand" href="${rel(page, 'public/index.html')}"><img src="${rel(page, 'public/assets/mark.svg')}" alt="" width="28" height="28">${esc(S.name)}</a>
<nav class="site-nav" aria-label="Site">${links}</nav>
</div></header>`;
}

function siteFooter(page) {
  const col = (title, items) => `<div><h2>${esc(title)}</h2><ul>${items.map(([l, to]) =>
    `<li><a href="${/^https?:/.test(to) ? to : rel(page, to)}">${esc(l)}</a></li>`).join('')}</ul></div>`;
  return `<footer class="site-footer"><div class="wrap">
<div class="footer-cols">
${col('Product', [['Overview', 'public/index.html'], ['Get Scape', 'index.html'], ['Design kit', 'public/design/index.html'], ['System', 'public/system/index.html']])}
${col('Docs', [['Documentation', 'public/docs/index.html'], ['Local development', 'public/docs/guides/local-development.html'], ['Self-hosting', 'public/docs/guides/self-hosting.html'], ['HTTP API', 'public/docs/api.html']])}
${col('Agents', [['llm.txt', 'public/llm.txt'], ['AGENTS.md', 'public/docs/project/agents.html'], ['CLI and MCP', 'public/docs/guides/agents.html'], ['OpenAPI', 'public/docs/openapi.yaml']])}
${col('Project', [['Changelog', 'public/docs/project/changelog.html'], ['Roadmap', 'public/docs/project/roadmap.html'], ['Security', 'public/docs/project/security.html'], ['Source', S.repository]])}
</div>
<p class="footer-line">© ${YEAR} · ${esc(S.name)} · ${esc(S.version)} · ${esc(LICENSE)}</p>
</div></footer>`;
}

function page(path, { title, description, current, body }) {
  return `<!doctype html>
${header(path, TOOL)}<html lang="en">
<head>
${head(path, title, description)}
</head>
<body>
${siteHeader(path, current)}
<main id="main">
${body}
</main>
${siteFooter(path)}
</body>
</html>
`;
}

// ------------------------------------------------------------------ assets
const copy = (from, to) => { SITE.add(to); emit(to, readFileSync(resolve(ROOT, from))); };
const markSvg = read('apps/web/public/icon.svg');
emit('public/assets/mark.svg', markSvg);
const shots = readdirSync(resolve(ROOT, 'docs/screenshots')).filter((f) => f.endsWith('.png')).sort();
copy('docs/screenshot.png', 'public/assets/screenshot.png');
for (const f of shots) copy(`docs/screenshots/${f}`, `public/assets/screenshots/${f}`);
const FONTS = [
  ['apps/web/node_modules/@fontsource-variable/geist', 'geist-latin-wght-normal.woff2', 'geist'],
  ['apps/web/node_modules/@fontsource-variable/geist-mono', 'geist-mono-latin-wght-normal.woff2', 'geist-mono'],
];
for (const [pkg, file, lic] of FONTS) {
  if (!exists(`${pkg}/files/${file}`)) fail(`font missing: ${pkg}/files/${file} (run \`make setup\`)`);
  copy(`${pkg}/files/${file}`, `public/assets/fonts/${file}`);
  if (lic) copy(`${pkg}/LICENSE`, `public/assets/fonts/LICENSE-${lic}.txt`);
}
emit('public/docs/openapi.yaml', openapiText);

// ------------------------------------------------------------------ markdown
const slug = (s) => s.toLowerCase().replace(/<[^>]+>/g, '').replace(/&[a-z]+;|&#\d+;/g, '').replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s+/g, '-');

function renderMarkdown(src, out) {
  const ids = new Map();
  const toc = [];
  const md = new Marked({ gfm: true });
  md.use({
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens);
        const base = slug(html) || 'section';
        const n = ids.get(base) ?? 0;
        ids.set(base, n + 1);
        const id = n ? `${base}-${n}` : base;
        if (depth === 2) toc.push([id, html.replace(/<a [^>]*>|<\/a>/g, '')]);
        return `<h${depth} id="${id}">${html}</h${depth}>\n`;
      },
      link({ href, title, tokens }) {
        const text = this.parser.parseInline(tokens);
        const to = resolveLink(src, out, href);
        if (to.code) return text.includes('<code>') || text === esc(to.code) ? `<code>${esc(to.code)}</code>` : `${text} (<code>${esc(to.code)}</code>)`;
        return `<a href="${esc(to.href)}"${title ? ` title="${esc(title)}"` : ''}>${text}</a>`;
      },
      image({ href, text }) {
        const to = resolveLink(src, out, href, true);
        return `<img src="${esc(to.href)}" alt="${esc(text)}" loading="lazy">`;
      },
      table(token) {
        const cell = (c) => this.parser.parseInline(c.tokens);
        const al = (a) => (a ? ` style="text-align:${a}"` : '');
        const headRow = token.header.map((c, i) => `<th${al(token.align[i])}>${cell(c)}</th>`).join('');
        const rows = token.rows.map((r) => `<tr>${r.map((c, i) => `<td${al(token.align[i])}>${cell(c)}</td>`).join('')}</tr>`).join('\n');
        return `<div class="table"><table><thead><tr>${headRow}</tr></thead><tbody>\n${rows}\n</tbody></table></div>\n`;
      },
    },
  });
  const html = md.parse(read(src));
  return { html, toc };
}

const broken = [];
/** Resolve a link in a source file to a site page, a site file, or a repository file shown as code. */
function resolveLink(src, out, href, image = false) {
  if (/^(https?:|mailto:)/.test(href)) return { href };
  if (href.startsWith('#')) return { href };
  const [path, hash = ''] = href.split('#');
  const anchor = hash ? `#${hash}` : '';
  let target = posix.normalize(posix.join(posix.dirname(src), path));
  if (path.endsWith('/') && !target.endsWith('/')) target += '/';
  if (image) {
    const media = `public/assets/media/${target.replace(/\//g, '-')}`;
    if (!exists(target)) { broken.push(`${src}: image ${href}`); return { href }; }
    copy(target, media);
    return { href: rel(out, media) };
  }
  const p = PAGE_BY_SRC.get(target) ?? PAGE_BY_SRC.get(target.replace(/\/$/, '') + '/');
  if (p) return { href: rel(out, p.out) + anchor };
  if (SITE.has(target) || target.startsWith('public/')) {
    if (!SITE.has(target) && !exists(target)) broken.push(`${src}: ${href}`);
    return { href: rel(out, target) + anchor };
  }
  if (!exists(target.replace(/\/$/, ''))) { broken.push(`${src}: ${href}`); return { code: href }; }
  return { code: target.replace(/\/$/, isDir(target) ? '/' : '') };
}

// ------------------------------------------------------------------ docs pages
const FLAT = PAGES;
function docsPage(p, content, toc) {
  const i = FLAT.indexOf(p);
  const prev = FLAT[i - 1];
  const next = FLAT[i + 1];
  const nav = GROUPS.map(([g]) => `<h2>${g}</h2><ul>${PAGES.filter((x) => x.group === g).map((x) =>
    `<li><a href="${rel(p.out, x.out)}"${x === p ? ' aria-current="page"' : ''}>${esc(x.title)}</a></li>`).join('')}</ul>`).join('\n');
  const tocHtml = toc.length
    ? `<aside class="toc" aria-label="On this page"><h2>On this page</h2><ul>${toc.map(([id, t]) => `<li><a href="#${id}">${t}</a></li>`).join('')}</ul></aside>`
    : '<aside class="toc" aria-hidden="true"></aside>';
  const src = p.src.endsWith('/') || p.src === 'api/openapi.yaml' ? '' :
    `<p class="muted"><small>Source: <code>${esc(p.src)}</code></small></p>`;
  const pager = `<nav class="pager" aria-label="Previous and next">${prev ? `<a class="prev" href="${rel(p.out, prev.out)}"><small>Previous</small>${esc(prev.title)}</a>` : ''}${next ? `<a class="next" href="${rel(p.out, next.out)}"><small>Next</small>${esc(next.title)}</a>` : ''}</nav>`;
  return page(p.out, {
    title: p.title,
    current: p.out,
    body: `<div class="wrap docs">
<div>
<input type="checkbox" id="nav-toggle" class="nav-toggle">
<label for="nav-toggle" class="nav-fold">Contents</label>
<nav class="docs-nav" aria-label="Documentation">
${nav}
</nav>
</div>
<article class="prose">
${content}
${src}
${pager}
</article>
${tocHtml}
</div>`,
  });
}

for (const p of PAGES) {
  if (p.src === 'api/openapi.yaml') {
    const { html, toc } = apiPage();
    emit(p.out, docsPage(p, html, toc));
  } else if (p.src === 'docs/decisions/') {
    const rows = PAGES.filter((x) => x.group === 'Decisions' && x !== p).map((x) => {
      const status = /^Status:\s*(.+)$/m.exec(read(x.src))?.[1] ?? '';
      return `<tr><td><a href="${rel(p.out, x.out)}">${esc(x.title)}</a></td><td>${esc(status)}</td></tr>`;
    }).join('\n');
    emit(p.out, docsPage(p, `<h1 id="decisions">Decisions</h1>
<p>One record per architectural or dependency decision: its context, the decision, and the consequences. Sources are in <code>docs/decisions/</code>.</p>
<div class="table"><table><thead><tr><th>Decision</th><th>Status</th></tr></thead><tbody>
${rows}
</tbody></table></div>`, []));
  } else {
    const { html, toc } = renderMarkdown(p.src, p.out);
    emit(p.out, docsPage(p, html, toc));
  }
}

function apiPage() {
  const ops = [];
  for (const [path, item] of Object.entries(API.paths)) {
    for (const [method, op] of Object.entries(item)) ops.push({ path, method: method.toUpperCase(), ...op });
  }
  const auth = (op) => {
    const s = op.security ?? API.security ?? [];
    if (!s.length) return 'none';
    return s.map((x) => Object.keys(x).join(' + ')).join(' or ');
  };
  const ref = (o) => o?.$ref?.split('/').pop();
  const body = (op) => ref(op.requestBody?.content?.['application/json']?.schema) ?? (op.requestBody ? Object.keys(op.requestBody.content ?? {})[0] : '');
  const resp = (op) => {
    const ok = op.responses?.['200'] ?? op.responses?.['201'] ?? op.responses?.['204'] ?? op.responses?.['206'];
    const c = ok?.content ?? {};
    const k = Object.keys(c)[0];
    if (!k) return op.responses?.['204'] ? '204 No Content' : '';
    return ref(c[k].schema) ?? k;
  };
  const sch = (n) => (n && API.components?.schemas?.[n] ? `<a href="#schema-${slug(n)}"><code>${esc(n)}</code></a>` : n ? `<code>${esc(n)}</code>` : '');
  const toc = [];
  let html = `<h1 id="http-api">HTTP API</h1>
<p>${ops.length} operations, generated from <a href="openapi.yaml"><code>openapi.yaml</code></a> (OpenAPI ${esc(API.openapi)}), which is generated from <code>packages/core/src/routes.ts</code> and <code>schemas.ts</code>. A server test fails if a live route is missing from that contract.</p>
<h2 id="authentication">Authentication</h2>
<div class="table"><table><thead><tr><th>Scheme</th><th>How</th></tr></thead><tbody>
${Object.entries(API.components?.securitySchemes ?? {}).map(([k, v]) => `<tr><td><code>${esc(k)}</code></td><td>${esc(v.description ?? `${v.type} ${v.scheme ?? v.in ?? ''} ${v.name ?? ''}`)}</td></tr>`).join('\n')}
</tbody></table></div>\n`;
  toc.push(['authentication', 'Authentication']);
  for (const tag of API.tags.map((t) => t.name)) {
    const list = ops.filter((o) => (o.tags ?? [])[0] === tag);
    if (!list.length) continue;
    const id = slug(tag);
    toc.push([id, esc(tag)]);
    html += `<h2 id="${id}">${esc(tag)}</h2>
<div class="table"><table><thead><tr><th>Operation</th><th>Does</th><th>Auth</th><th>Body</th><th>Returns</th></tr></thead><tbody>
${list.map((o) => `<tr><td><span class="method">${o.method}</span> <code>${esc(o.path)}</code></td><td>${esc(o.summary ?? '')}</td><td>${esc(auth(o))}</td><td>${sch(body(o))}</td><td>${sch(resp(o))}</td></tr>`).join('\n')}
</tbody></table></div>\n`;
  }
  toc.push(['schemas', 'Schemas']);
  html += `<h2 id="schemas">Schemas</h2>\n`;
  for (const [name, s] of Object.entries(API.components?.schemas ?? {})) {
    html += `<h3 id="schema-${slug(name)}">${esc(name)}</h3>\n<pre><code>${esc(JSON.stringify(s, null, 2))}</code></pre>\n`;
  }
  return { html, toc };
}

// ------------------------------------------------------------------ design kit
{
  const T = readJson('public/design/tokens.json');
  const out = 'public/design/index.html';
  const swatches = (theme, group, prefix) => `<ul class="swatches">${Object.entries(T[group][theme]).map(([k, v]) =>
    `<li class="swatch"><i style="background:var(--color-${prefix}${k})"></i><b>${esc(k)}</b><code>${esc(v)}</code></li>`).join('')}</ul>`;
  const pane = (theme) => `<div class="theme-pane" data-theme="${theme}">
<h3>${theme === 'dark' ? 'Dark (default)' : 'Light'}</h3>
<p class="muted">System roles from Neue, with Scape's overrides.</p>
${swatches(theme, 'colors', '')}
<h3>Product roles</h3>
<p class="muted">Covers, waveform, studio lanes, accents and illustration colours. Defined in <code>overrides.json</code>, never in components.</p>
${swatches(theme, 'productColors', 'product-')}
</div>`;
  const type = Object.entries(T.typography).map(([k, v]) =>
    `<div class="type-row"><span style="font-family:var(--type-${k}-family);font-size:var(--type-${k}-size);font-weight:var(--type-${k}-weight);line-height:var(--type-${k}-line);letter-spacing:var(--type-${k}-tracking)">Glass Hours, take 3</span><code>${esc(k)} · ${esc(v.family)} ${esc(v.size)} / ${esc(v.lineHeight)} · ${esc(v.weight)}</code></div>`).join('\n');
  const space = Object.entries(T.spacing).filter(([k]) => /^s-\d+$/.test(k)).map(([k, v]) =>
    `<li><code>--spacing-${esc(k)} · ${esc(v)}</code><span class="bar" style="width:var(--spacing-${k})"></span></li>`).join('');
  const radius = Object.entries(T.rounded).map(([k, v]) =>
    `<li class="tile" style="border-radius:var(--rounded-${k})"><code>${esc(k)} · ${esc(v)}</code></li>`).join('');
  const elev = Object.entries(T.elevation.dark).map(([k]) =>
    `<li class="tile" style="box-shadow:var(--elevation-${k});border-radius:var(--rounded-md)"><code>${esc(k)}</code></li>`).join('');
  const checks = T.contrastChecks.map((c) => `<tr><td>${esc(c.theme)}</td><td><code>${esc(c.fg)}</code> on <code>${esc(c.bg)}</code></td><td>${c.ratio.toFixed(2)}:1</td><td>≥ ${c.min}</td></tr>`).join('\n');
  emit(out, page(out, {
    title: 'Design kit',
    current: out,
    body: `<div class="wrap kit">
<header class="hero">
<div>
<p class="eyebrow">${esc(T.system)} · brand ${esc(T.brand)}</p>
<h1 class="display">Design kit</h1>
<p class="lead">Every colour, type role, space, radius and elevation Scape uses, rendered from the same <code>tokens.css</code> the app loads, so this page cannot disagree with it.</p>
<div class="actions">
<a class="btn btn-primary" href="DESIGN.md">DESIGN.md</a>
<a class="btn" href="tokens.css">tokens.css</a>
<a class="btn" href="overrides.json">overrides.json</a>
<a class="btn" href="system.json">system.json</a>
</div>
</div>
</header>
<section aria-labelledby="colours"><h2 id="colours">Colour</h2>
${pane('dark')}
${pane('light')}
</section>
<section aria-labelledby="palette"><h2 id="palette">Palette</h2>
<p class="muted">OKLCH, on the 52 colour standard: neutrals carry the interface; ${esc(T.brandFamily)} is the one brand family; the rest are for status, data and identity. Components use the semantic roles above, never these shades.</p>
${[...new Set(Object.keys(T.palette).map((k) => k.replace(/-\d+$/, '')))].map((f) => `<h3>${esc(f)}${f === T.brandFamily ? ' · brand' : ''}</h3><ul class="ramp">${Object.entries(T.palette).filter(([k]) => k.replace(/-\d+$/, '') === f).map(([k, v]) => `<li><i style="background:var(--${k})"></i><code>${esc(k.split('-').pop())}</code><span class="sr-only">${esc(v)}</span></li>`).join('')}</ul>`).join('\n')}
</section>
<section aria-labelledby="type"><h2 id="type">Type roles</h2>
<p class="muted">Fonts: ${Object.entries(T.fonts).map(([k, v]) => `${esc(k)} <code>${esc(String(v).split(',')[0])}</code>`).join(' · ')}. Sizes scale with the app's text-size setting.</p>
${type}
</section>
<section aria-labelledby="space"><h2 id="space">Space</h2><ul class="scale">${space}</ul></section>
<section aria-labelledby="radius"><h2 id="radius">Radius</h2><ul class="tiles">${radius}</ul></section>
<section aria-labelledby="elevation"><h2 id="elevation">Elevation</h2><ul class="tiles">${elev}</ul></section>
<section aria-labelledby="contrast"><h2 id="contrast">Contrast</h2>
<p class="muted">Measured by <code>tools/design/build.mjs</code>; the build fails below the minimum (4.5:1 for text, 3:1 for control boundaries).</p>
<div class="prose"><div class="table"><table class="contrast-table"><thead><tr><th>Theme</th><th>Pair</th><th>Ratio</th><th>Minimum</th></tr></thead><tbody>
${checks}
</tbody></table></div></div>
</section>
</div>`,
  }));
}

// ------------------------------------------------------------------ system graph
{
  const out = 'public/system/index.html';
  // [id, label, path, kind, x, y]
  const W = 200, H = 64;
  const N = [
    ['native', 'Native shells', 'apps/native', 'app', 40, 40],
    ['web', 'Web client', 'apps/web', 'app', 320, 40],
    ['tokens', 'Design tokens', 'public/design', 'lib', 600, 40],
    ['site', 'Public site', 'public/', 'app', 880, 40],
    ['idb', 'IndexedDB', 'library + outbox', 'store', 40, 200],
    ['core', 'Domain and contract', 'packages/core', 'lib', 600, 200],
    ['cli', 'CLI and MCP', 'apps/cli', 'app', 40, 360],
    ['server', 'Server', 'apps/server', 'app', 320, 360],
    ['sqlite', 'SQLite', 'node:sqlite records', 'store', 600, 360],
    ['demucs', 'Demucs', 'stem separation', 'tool', 40, 520],
    ['ffmpeg', 'ffmpeg', 'probe, renditions, export', 'tool', 320, 520],
    ['blobs', 'Blob store', 'AES-256-GCM chunks', 'store', 600, 520],
  ];
  const E = [
    ['web', 'core', 'models'], ['web', 'server', 'HTTP + SSE'], ['web', 'idb', 'offline store'], ['web', 'tokens', 'styles'],
    ['native', 'web', 'wraps build'], ['cli', 'server', 'HTTP'],
    ['server', 'core', 'routes, schemas'], ['server', 'sqlite', 'records'], ['server', 'blobs', 'audio'],
    ['server', 'ffmpeg', 'media'], ['server', 'demucs', 'stems'], ['site', 'tokens', 'styles'], ['site', 'core', 'OpenAPI'],
  ];
  const at = Object.fromEntries(N.map(([id, , , , x, y]) => [id, { x, y }]));
  const anchor = (a, b) => {
    const ca = { x: a.x + W / 2, y: a.y + H / 2 }, cb = { x: b.x + W / 2, y: b.y + H / 2 };
    const dx = cb.x - ca.x, dy = cb.y - ca.y;
    const k = Math.min(Math.abs(dx) ? (W / 2) / Math.abs(dx) : Infinity, Math.abs(dy) ? (H / 2) / Math.abs(dy) : Infinity);
    return { x: +(ca.x + dx * k).toFixed(1), y: +(ca.y + dy * k).toFixed(1) };
  };
  const edges = E.map(([a, b, label]) => {
    const p = anchor(at[a], at[b]);
    const q = anchor(at[b], at[a]);
    const mx = +((p.x + q.x) / 2).toFixed(1), my = +((p.y + q.y) / 2 - 6).toFixed(1);
    return `<g><line class="edge" x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" marker-end="url(#arrow)"/><text class="edge-label" x="${mx}" y="${my}" text-anchor="middle">${esc(label)}</text></g>`;
  }).join('\n');
  const nodes = N.map(([id, label, path, kind, x, y]) =>
    `<g class="node ${kind}" id="node-${id}"><rect x="${x}" y="${y}" width="${W}" height="${H}" rx="10"/><text x="${x + 16}" y="${y + 27}">${esc(label)}</text><text class="sub" x="${x + 16}" y="${y + 47}">${esc(path)}</text></g>`).join('\n');
  const svg = `<svg viewBox="0 0 1120 624" role="img" aria-labelledby="graph-title graph-desc" xmlns="http://www.w3.org/2000/svg">
<title id="graph-title">How Scape's parts connect</title>
<desc id="graph-desc">Each arrow points from a part to something it uses. ${E.map(([a, b, l]) => `${N.find((n) => n[0] === a)[1]} uses ${N.find((n) => n[0] === b)[1]} for ${l}.`).join(' ')}</desc>
<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z"/></marker></defs>
${edges}
${nodes}
</svg>`;
  const rows = N.map(([id, label, path, kind]) => {
    const uses = E.filter(([a]) => a === id).map(([, b, l]) => `${N.find((n) => n[0] === b)[1]} (${l})`);
    return `<tr><td>${esc(label)}</td><td><code>${esc(path)}</code></td><td>${esc(kind)}</td><td>${esc(uses.join(', ') || '—')}</td></tr>`;
  }).join('\n');
  emit(out, page(out, {
    title: 'System',
    current: out,
    body: `<div class="wrap">
<header class="hero"><div>
<p class="eyebrow">System</p>
<h1 class="display">How the parts connect</h1>
<p class="lead">One web client runs everywhere, offline-first, and syncs with a self-hosted server that keeps audio encrypted at rest. Each arrow points from a part to what it uses. The full account is in <a href="../docs/architecture.html">Architecture</a>.</p>
</div></header>
<div class="graph">${svg}</div>
<ul class="legend" aria-label="Legend">
<li><i class="app"></i>Deployable or surface</li>
<li><i class="lib"></i>Shared source</li>
<li><i class="store"></i>Storage</li>
<li><i class="tool"></i>External process</li>
<li><i class="arrow">→</i>uses</li>
</ul>
<div class="prose" style="max-width:none;margin-top:var(--spacing-s-9)"><div class="table"><table><thead><tr><th>Part</th><th>Where</th><th>Kind</th><th>Uses</th></tr></thead><tbody>
${rows}
</tbody></table></div></div>
</div>`,
  }));
}

// ------------------------------------------------------------------ landing page regions
const START = `make setup &amp;&amp; make seed
make dev            # http://localhost:5173 — admin@scape.station.center / demo-placeholder-password
make build &amp;&amp; make up  # one server on http://localhost:8080`;

function fillRegions(path, regions) {
  let html = read(path);
  for (const [name, content] of Object.entries(regions)) {
    const re = new RegExp(`(<!-- station:${name} -->)[\\s\\S]*?(<!-- /station:${name} -->)`, 'g');
    if (!re.test(html)) fail(`${path} lacks the region <!-- station:${name} --> … <!-- /station:${name} -->`);
    html = html.replace(re, (_, a, b) => `${a}\n${content}\n${b}`);
  }
  emit(path, html);
}
fillRegions('public/index.html', {
  head: head('public/index.html', S.name),
  header: siteHeader('public/index.html', 'public/index.html'),
  footer: siteFooter('public/index.html'),
  version: `<p class="eyebrow">Version ${esc(S.version)} · ${esc(RELEASE)} · ${esc(LICENSE)} · ${esc(S.status)}</p>`,
  start: `<pre><code>${START}</code></pre>`,
});

// ------------------------------------------------------------------ root resource page
{
  const out = 'index.html';
  const mcp = JSON.stringify({ mcpServers: { scape: { command: 'node', args: ['/absolute/path/to/scape/apps/cli/bin/scape.mjs', 'mcp'], env: { SCAPE_SERVER: 'http://localhost:8080', SCAPE_TOKEN: 'paste the token from scape login' } } } }, null, 2);
  const row = (n, title, text, links) => `<li><span class="num">${n}</span><h2>${esc(title)}</h2><div><p class="muted">${text}</p><p class="links">${links.map(([l, to]) => `<a href="${to.startsWith('http') ? to : rel(out, to)}">${esc(l)}</a>`).join('')}</p></div></li>`;
  emit(out, `<!doctype html>
${header(out, TOOL)}<html lang="en">
<head>
${head(out, `Get ${S.name}`)}
</head>
<body>
${siteHeader(out, out)}
<main id="main"><div class="wrap">
<header class="hero"><div>
<p class="eyebrow">Resource page</p>
<h1 class="display">Get ${esc(S.name)}</h1>
<p class="lead">${esc(S.purpose)}</p>
<p class="meta-line">Version ${esc(S.version)} · released ${esc(RELEASE)} · ${esc(LICENSE)} · requires ${esc(REQUIREMENTS)}</p>
</div></header>
<ol class="rows">
${row('01', 'Run it', 'Install, seed the development accounts and start the server and web app. Then open <code>http://localhost:5173</code>.', [['Local development', 'public/docs/guides/local-development.html'], ['Dev logins', 'public/docs/guides/dev-logins.html'], ['Self-hosting', 'public/docs/guides/self-hosting.html']])}
${row('02', 'Read the docs', 'Guides, architecture, the HTTP API, decisions, and the agent entry point.', [['Documentation', 'public/docs/index.html'], ['llm.txt', 'public/llm.txt'], ['HTTP API', 'public/docs/api.html']])}
${row('03', 'See it', 'The product, the design kit it is built from, and how its parts connect.', [['Overview', 'public/index.html'], ['Design kit', 'public/design/index.html'], ['System graph', 'public/system/index.html']])}
${row('04', 'Get the source', `The repository, its history and rules. <code>make dist</code> writes <code>dist/${esc(S.id)}-${esc(S.version)}.zip</code> and its <code>.sha256</code> from tracked files.`, [['README', 'README.md'], ['CHANGELOG', 'CHANGELOG.md'], ['AGENTS.md', 'AGENTS.md'], ['Repository', S.repository]])}
</ol>
<section class="band"><h2 class="section">Commands</h2>
<pre><code>make setup        # install from the lockfile
make dev          # server :8080 + web app :5173, with reload
make up           # run the built server on :8080 (make down stops it)
make validate     # every check, in Station order
make e2e          # browser checks against the built stack
make site-serve   # serve this page and public/ on :4173
make dist         # dist/${esc(S.id)}-${esc(S.version)}.zip + .sha256</code></pre>
</section>
<section class="band"><h2 class="section">Connect an agent</h2>
<div class="split">
<div><p class="muted">Add the MCP server to a client config. Run <code>scape login</code> first, or pass the server and token here. ${TOOLS.length} tools; none delete anything.</p>
<pre><code>${esc(mcp)}</code></pre></div>
<div><p class="muted">Or use the CLI from a script:</p>
<pre><code>node apps/cli/bin/scape.mjs login http://localhost:8080 admin@scape.station.center
node apps/cli/bin/scape.mjs projects --json
node apps/cli/bin/scape.mjs note &lt;trackId&gt; "Vocal is late into the chorus" --at 1:42</code></pre>
<p class="muted">Details: <a href="public/docs/guides/agents.html">CLI and MCP</a> · <a href="public/llm.txt">llm.txt</a></p></div>
</div>
</section>
</div></main>
<footer class="site-footer"><div class="wrap">
<div class="footer-cols">
<div><h2>Site</h2><ul><li><a href="public/index.html">Overview</a></li><li><a href="public/design/index.html">Design kit</a></li><li><a href="public/system/index.html">System</a></li></ul></div>
<div><h2>Docs</h2><ul><li><a href="public/docs/index.html">Documentation</a></li><li><a href="public/llm.txt">llm.txt</a></li><li><a href="README.md">README</a></li></ul></div>
</div>
<p class="footer-line">© ${YEAR} · ${esc(S.name)} · ${esc(S.version)} · ${esc(LICENSE)}</p>
</div></footer>
</body>
</html>
`);
}

// ------------------------------------------------------------------ llm.txt
{
  const agents = read('AGENTS.md');
  const section = (name) => {
    const m = new RegExp(`^## ${name}\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, 'm').exec(agents);
    if (!m) fail(`AGENTS.md lacks "## ${name}"`);
    return m[1].trim();
  };
  const pages = [...SITE].filter((p) => p === 'index.html' || (p.startsWith('public/') && /\.(html|txt|yaml)$/.test(p))).sort()
    .map((p) => `- ${p}${PAGES.find((x) => x.out === p) ? ` — ${PAGES.find((x) => x.out === p).title}` : ''}`);
  const ops = [];
  for (const [path, item] of Object.entries(API.paths)) for (const [m, op] of Object.entries(item)) ops.push(`- ${m.toUpperCase()} ${path} — ${op.summary}`);
  const txt = `${header('public/llm.txt', TOOL)}# ${S.name}

> ${S.purpose}

Version: ${S.version} (${RELEASE})
Status: ${S.status}
License: ${LICENSE}
Repository: ${S.repository}
Paths below are relative to the repository root; on the site, public/ is the root.

## Pages

${pages.join('\n')}

## Read first

${section('Read first')}

## Run

${section('Run')}

## Never

${section('Never')}

## MCP tools (scape mcp, stdio)

${TOOLS.map((t) => `- ${t.name} — ${t.description}${t.annotations?.readOnlyHint ? ' (read-only)' : ''}`).join('\n')}

## HTTP operations (${ops.length}; contract: api/openapi.yaml)

${ops.join('\n')}
`;
  emit('public/llm.txt', txt);
}

if (broken.length) {
  for (const b of broken) console.error(`broken link: ${b}`);
  fail(`${broken.length} broken link(s)`);
}
done(TOOL);
