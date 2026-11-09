// Resolves the pinned design system (Neue 2.0.0, vendored and checksummed)
// plus Scape's overrides into tokens, verifies contrast in both themes, and
// writes public/design/{DESIGN.md,tokens.json,tokens.css} and the app's
// tokens.css. Usage: node tools/design/build.mjs [--check]
import { createHash } from 'node:crypto';
import { parse } from 'yaml';
import { stringify } from 'yaml';
import { done, emit, header, read, readJson, CHECK } from '../lib/gen.mjs';

const TOOL = 'tools/design/build.mjs';
const sys = readJson('public/design/system.json');
const ov = readJson(`public/design/${sys.overrides}`);
const station = readJson('station.json');
const failures = [];

// ------------------------------------------------------------ pinned source
const src = read(sys.source);
const sums = read(sys.source.replace(/DESIGN\.md$/, 'SHA256SUMS'));
const want = /^([0-9a-f]{64})\s+DESIGN\.md/m.exec(sums)?.[1];
const have = createHash('sha256').update(src).digest('hex');
if (want !== have) failures.push(`${sys.source}: checksum ${have} does not match SHA256SUMS (${want}); the kept copy drifted`);

const fm = /^---\n([\s\S]*?)\n---\n/.exec(src);
const front = parse(fm[1]);
const body = src.slice(fm[0].length);
const ext = {};
for (const m of body.matchAll(/```yaml-extension\n([\s\S]*?)```/g)) Object.assign(ext, parse(m[1]));

// ------------------------------------------------------------ resolve
const strip = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith('$')));

function resolveRefs(value, scope, depth = 0) {
  if (typeof value !== 'string' || depth > 8) return value;
  return value.replace(/\{([a-z-]+)\.([a-z0-9-]+)\}/g, (_, group, key) => {
    const v = scope[group]?.[key];
    if (v === undefined) { failures.push(`unresolved reference {${group}.${key}}`); return ''; }
    return resolveRefs(String(v), scope, depth + 1);
  });
}

// ------------------------------------------------------------ palette (52 colour standard)
const STEPS = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'];
const pal = ov.palette;
const f3 = (n) => +n.toFixed(3);
const palette = {};
for (const [k, v] of Object.entries(strip(pal.neutral))) palette[`neutral-${k}`] = v;
for (const [name, f] of Object.entries(pal.families)) {
  for (const step of STEPS) {
    const n = Number(step);
    const l = n === 500 ? f.l : n < 500 ? f.l + (0.975 - f.l) * pal.lightness[step] : f.l - (f.l - 0.275) * pal.lightness[step];
    const ll = l;
    palette[`${name}-${step}`] = `oklch(${f3(ll)} ${f3(f.c * pal.chroma[step])} ${f.h})`;
  }
}
const PALETTE_REF = /^\{palette\.([a-z]+-\d+)\}(?:\/([\d.]+))?$/;
/** `{palette.x}` → the shade; `{palette.x}/a` → the shade at alpha a. */
function paletteValue(v) {
  const m = PALETTE_REF.exec(v);
  if (!m) return v;
  const base = palette[m[1]];
  if (!base) { failures.push(`unknown palette shade ${m[1]}`); return v; }
  return m[2] ? base.replace(/\)$/, ` / ${m[2]})`) : base;
}
/** The CSS form: a plain shade stays a reference to its palette token. */
const cssValue = (v) => { const m = PALETTE_REF.exec(v); return m && !m[2] ? `var(--${m[1]})` : paletteValue(v); };
const paletteMap = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, paletteValue(String(v))]));

function themeColors(theme) {
  const base = { ...front.colors };
  if (theme === 'dark') Object.assign(base, ext.themes.dark);
  Object.assign(base, paletteMap(strip(ov.colors[theme])));
  const scope = { colors: base, spacing: front.spacing };
  return Object.fromEntries(Object.entries(base).map(([k, v]) => [k, resolveRefs(String(v), scope)]));
}

const colors = { dark: themeColors('dark'), light: themeColors('light') };
const productSrc = {
  dark: { ...strip(ov.product.both), ...strip(ov.product.dark) },
  light: { ...strip(ov.product.both), ...strip(ov.product.light) },
};
const product = { dark: paletteMap(productSrc.dark), light: paletteMap(productSrc.light) };
const spacing = Object.fromEntries(Object.entries(front.spacing).map(([k, v]) => [k, resolveRefs(String(v), { spacing: front.spacing })]));
const rounded = front.rounded;
const fonts = strip(ov.fonts);
const familyFor = (f) => (/mono/i.test(f) ? 'mono' : 'ui');
const typography = Object.fromEntries(Object.entries(front.typography).map(([role, t]) => {
  const o = ov.typography?.[role] ?? {};
  return [role, {
    family: o.fontFamily ?? familyFor(t.fontFamily),
    size: t.fontSize,
    weight: o.fontWeight ?? t.fontWeight,
    lineHeight: t.lineHeight,
    letterSpacing: o.letterSpacing ?? t.letterSpacing,
  }];
}));
const elevation = {
  dark: { ...ext.elevation.dark, ...strip(ov.elevation.dark) },
  light: { ...ext.elevation.light, ...strip(ov.elevation.light) },
};
const motion = ext.motion;
const zIndex = ext['z-index'];
const fluid = ext['fluid-type'];
const sizes = strip(ov.sizes);
const aliases = strip(ov.aliases);
const contrastSrc = { dark: strip(ov.contrast.dark), light: strip(ov.contrast.light) };
const contrast = { dark: paletteMap(contrastSrc.dark), light: paletteMap(contrastSrc.light) };

// ------------------------------------------------------------ contrast
/** Opaque oklch(L C H) → linear sRGB, clipped to the gamut the screen shows. Translucent colours are not measured. */
function linear(c) {
  const m = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)$/.exec(c);
  if (!m) return null;
  const [L, C, H] = m.slice(1).map(Number);
  const a = C * Math.cos((H * Math.PI) / 180), b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s,
  ].map((x) => Math.min(1, Math.max(0, x)));
}
function lum(c) {
  const v = linear(c);
  if (!v) return null;
  const [r, g, b] = v;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a, b) {
  const la = lum(a), lb = lum(b);
  if (la === null || lb === null) return null;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
const PAIRS = [
  ...['on-surface', 'on-surface-2', 'on-surface-3'].flatMap((t) => ['background', 'surface', 'surface-2'].map((b) => [t, b, 4.5])),
  ['on-primary', 'primary', 4.5], ['on-inverse-surface', 'inverse-surface', 4.5], ['on-error', 'error', 4.5],
  ['error', 'background', 4.5], ['success', 'background', 4.5], ['warning', 'background', 4.5],
  ...['background', 'surface', 'surface-2'].map((b) => ['outline-strong', b, 3]),
  ['focus', 'background', 3], ['primary', 'background', 3],
];
const measured = [];
for (const theme of ['dark', 'light']) {
  for (const [fg, bg, min] of PAIRS) {
    const r = ratio(colors[theme][fg], colors[theme][bg]);
    if (r === null) continue;
    measured.push({ theme, fg, bg, ratio: Math.round(r * 100) / 100, min });
    if (r < min) failures.push(`${theme}: ${fg} on ${bg} is ${r.toFixed(2)}:1, needs ${min}:1`);
  }
  for (const a of ['lime', 'sky', 'violet', 'pink', 'mono']) {
    const r = ratio(product[theme][`accent-${a}`], colors[theme].background);
    if (r !== null && r < 3) failures.push(`${theme}: accent-${a} on background is ${r.toFixed(2)}:1, needs 3:1`);
    const on = ratio(product[theme][`on-accent-${a}`], product[theme][`accent-${a}`]);
    if (on === null || on < 4.5) failures.push(`${theme}: on-accent-${a} on accent-${a} is ${on?.toFixed(2)}:1, needs 4.5:1`);
  }
}

// ------------------------------------------------------------ OKLCH only
const COLOR_OK = /^(oklch\([^)]*\)|transparent|currentColor|none|var\(--[a-z0-9-]+\))$/;
const shadowOk = (v) => !/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(v);
for (const [where, set] of [['palette', { x: palette }], ['colors', colors], ['product', product], ['contrast', contrast]]) {
  for (const [theme, vals] of Object.entries(set)) {
    for (const [k, v] of Object.entries(vals)) if (!COLOR_OK.test(String(v).trim())) failures.push(`${where}.${theme}.${k} is ${v}; colours must be OKLCH`);
  }
}
for (const theme of ['dark', 'light']) for (const [k, v] of Object.entries(elevation[theme])) if (!shadowOk(v)) failures.push(`elevation.${theme}.${k} uses a non-OKLCH colour`);

// ------------------------------------------------------------ tokens.json
const tokens = {
  system: `${front.name.toLowerCase()}@${front.release}`, brand: sys.brand, product: station.name, version: station.version,
  fonts, typography, spacing, rounded, motion, zIndex, fluidType: fluid, sizes,
  palette, brandFamily: pal.brand, colors, productColors: product, contrast, elevation, aliases, contrastChecks: measured,
};

// ------------------------------------------------------------ tokens.css
const lines = [];
const decl = (name, value) => `  --${name}: ${value};`;
lines.push(':root {');
for (const [k, v] of Object.entries(palette)) lines.push(decl(k, v));
for (const [k, v] of Object.entries(fonts)) lines.push(decl(`font-${k}`, v));
lines.push('  --text-scale: 1;');
for (const [k, v] of Object.entries(spacing)) lines.push(decl(`spacing-${k}`, v));
for (const [k, v] of Object.entries(rounded)) lines.push(decl(`rounded-${k}`, v));
for (const [k, v] of Object.entries(motion)) lines.push(decl(`motion-${k}`, v));
for (const [k, v] of Object.entries(zIndex)) lines.push(decl(`z-${k}`, v));
for (const [role, t] of Object.entries(typography)) {
  const size = fluid[role] ? `clamp(${fluid[role].min}, ${fluid[role].fluid}, ${t.size})` : t.size;
  lines.push(decl(`type-${role}-family`, `var(--font-${t.family})`));
  lines.push(decl(`type-${role}-size`, `calc(${size} * var(--text-scale))`));
  lines.push(decl(`type-${role}-weight`, t.weight));
  lines.push(decl(`type-${role}-line`, t.lineHeight));
  lines.push(decl(`type-${role}-tracking`, t.letterSpacing));
}
for (const [k, v] of Object.entries(sizes)) lines.push(decl(k, /^fs-/.test(k) ? `calc(${v} * var(--text-scale))` : v));
lines.push('}', '');

const themeBlock = (theme) => {
  const out = [`  color-scheme: ${theme};`];
  const src = strip(ov.colors[theme]);
  for (const [k, v] of Object.entries(colors[theme])) out.push(decl(`color-${k}`, src[k] ? cssValue(src[k]) : v));
  for (const [k, v] of Object.entries(productSrc[theme])) out.push(decl(`color-product-${k}`, cssValue(String(v))));
  for (const [k, v] of Object.entries(elevation[theme])) out.push(decl(`elevation-${k}`, v));
  return out;
};
lines.push(":root, [data-theme='dark'] {", ...themeBlock('dark'), '}', '');
lines.push("[data-theme='light'] {", ...themeBlock('light'), '}', '');
lines.push('@media (prefers-color-scheme: light) {', '  :root:not([data-theme]) {', ...themeBlock('light').map((l) => '  ' + l), '  }', '}', '');
for (const theme of ['dark', 'light']) {
  lines.push(`[data-contrast='high'][data-theme='${theme}'] {`);
  for (const [k, v] of Object.entries(contrastSrc[theme])) lines.push(decl(`color-${k}`, cssValue(String(v))));
  lines.push('}', '');
}
lines.push("[data-density='compact'] { --hit: var(--hit-compact); }", '');
lines.push('/* App vocabulary → tokens (overrides.json `aliases`). */', ':root {');
for (const [k, v] of Object.entries(aliases)) {
  // A custom property that refers to itself is invalid at computed time and silently unsets it.
  if (k === v) { console.error(`overrides.json aliases: "${k}" refers to itself`); process.exit(1); }
  lines.push(decl(k, `var(--${v})`));
}
lines.push('  --accent: var(--color-primary);', '}', '');
const css = lines.join('\n');

// ------------------------------------------------------------ DESIGN.md
const table = (rows, head) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
const resolvedFront = {
  version: front.version, name: station.name, base: `${front.name} ${front.release}`, release: station.version,
  description: `${station.name} on ${front.name} ${front.release}: Neue's structure, spacing, radius, motion and components, with an OKLCH palette on the 52 colour standard (neutral foundation, lime as the one brand family) and Geist for interface and display type. Values below are the dark theme, Scape's default; the light theme is in tokens.json.`,
  colors: colors.dark, typography: Object.fromEntries(Object.entries(typography).map(([r, t]) => [r, { fontFamily: fonts[t.family].split(',')[0].replace(/'/g, ''), fontSize: t.size, fontWeight: t.weight, lineHeight: t.lineHeight, letterSpacing: t.letterSpacing }])),
  rounded, spacing,
};
const overrideRows = Object.keys(strip(ov.colors.dark)).map((k) => [`\`${k}\``, `\`${colors.dark[k]}\``, `\`${colors.light[k]}\``]);
const productRows = Object.keys(product.dark).map((k) => [`\`product-${k}\``, `\`${product.dark[k]}\``, `\`${product.light[k]}\``]);
const md = `${header('x.md', TOOL)}---
${stringify(resolvedFront, { lineWidth: 0 }).trim()}
---

# ${station.name} design

${station.name} uses **${front.name} ${front.release}** as its design system and records its brand as overrides. This file is generated from the pinned copy at \`${sys.source}\` (checksummed in \`SHA256SUMS\`) and \`public/design/${sys.overrides}\`; edit those, then run \`make site\`.

## What Scape changes

| Area | Neue | Scape |
|---|---|---|
| Interface type | DM Sans | Geist (variable); Geist Mono for timecodes and figures |
| Display type | DM Sans 500 | Geist 600 with tight tracking for \`headline-display\`, \`headline-lg\`, \`headline-md\` |
| Colour | Hex roles | OKLCH only: a neutral scale, fifteen generated families on one 11-step scale, roles that point at shades |
| Primary | Ink inversion | Lime, the one brand family; listeners can pick sky, violet, pink or mono in Settings |
| Default theme | Light | Dark (black), with light (near-white) and high-contrast variants |
| Product roles | — | Waveform, glass chrome, cover colours, generated-cover artwork, Studio lanes |

## Colour overrides

${table(overrideRows, ['Role', 'Dark', 'Light'])}

## Product roles

${table(productRows, ['Role', 'Dark', 'Light'])}

## Contrast

Measured on every build; the build fails below the minimum.

${table(measured.map((m) => [m.theme, `\`${m.fg}\` on \`${m.bg}\``, `${m.ratio}:1`, `${m.min}:1`]), ['Theme', 'Pair', 'Ratio', 'Minimum'])}

## ${front.name} ${front.release}

Everything not listed above follows ${front.name}. Its full text follows.

${body.replace(/^# Neue\n/, '').replace(/^## /gm, '### ')}`;

if (failures.length) {
  for (const f of failures) console.error(`design: ${f}`);
  process.exit(1);
}

emit('public/design/DESIGN.md', md);
emit('public/design/tokens.json', JSON.stringify(tokens, null, 2) + '\n');
emit('public/design/tokens.css', header('x.css', TOOL) + css);
emit(sys.outputs.app, header('x.css', TOOL) + css);
done('design');
if (!CHECK) console.log(`design: ${measured.length} contrast pairs measured`);
