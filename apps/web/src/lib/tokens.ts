/**
 * Reading design tokens from code. Colours live in tokens.css (generated from
 * public/design); code refers to them by name and never holds a raw value.
 */
const root = () => getComputedStyle(document.documentElement);

/** CSS value for a cover colour name (`cover-3`), for inline styles. */
export function coverVar(name: string | null | undefined): string {
  return `var(--color-product-${name && /^cover-\d+$/.test(name) ? name : 'cover-1'})`;
}

/** Resolved colour string for canvas drawing. */
export function tokenColor(name: string): string {
  return root().getPropertyValue(`--color-${name}`).trim();
}

export function coverColor(name: string | null | undefined): string {
  return tokenColor(`product-${name && /^cover-\d+$/.test(name) ? name : 'cover-1'}`);
}

/** Category family for a stable string (avatars), per Neue's always-available order. */
const FAMILIES = ['indigo', 'teal', 'pink', 'lime', 'violet', 'cyan', 'orange', 'purple', 'sky', 'emerald', 'yellow'];
export function familyFor(seed: string): string {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0;
  return FAMILIES[Math.abs(h) % FAMILIES.length];
}
