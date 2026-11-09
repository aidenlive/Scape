# 0012. A neutral OKLCH palette and Geist, replacing the warm editorial look

Status: Accepted · 2026-11-09 · Supersedes the brand choices in [0007](0007-neue-design-system.md); the Neue pin and the override mechanism stand.

## Context

The 1.0 look used cream and warm-ink surfaces, an orange primary and a serif display face. It read as a copy of a familiar AI chat product rather than as Scape. The 52 colour standard asks for OKLCH only, a neutral foundation, one brand family, a consistent 11-step scale for every family, and semantic tokens that components use instead of palette shades.

## Decision

- **Palette.** `overrides.json` defines `palette`. Neutral is listed explicitly: 0 is white and 950 is black. The other fifteen families are generated from their 500 shade on one lightness and chroma curve. The generator writes every shade as `--<family>-<step>`.
- **Semantic roles.** Every semantic and product role points at a shade, either directly (`{palette.neutral-900}`) or with an alpha value (`{palette.neutral-0}/0.08`). In the CSS, a direct reference stays a `var(--neutral-900)`. The standard's names (`--color-text`, `--color-text-secondary`, `--color-text-muted`, `--color-border`) are aliases of the Neue roles.
- **Brand.** Lime is the brand family: `lime-400` on black and `lime-700` on near-white, chosen to pass the 3:1 boundary and 4.5:1 label checks. Everything else is neutral. Listeners can pick sky, violet, pink or mono instead, and each choice carries its own on-colour.
- **Status colours.** Green, amber, red and blue are used for status only, at 400 in dark and at 700–800 in light, as the contrast checks require.
- **Artwork.** Covers are low-chroma tones, and the generated art is line work with a ring.
- **Type.** Geist and Geist Mono replace Inter, Instrument Serif and JetBrains Mono. Display roles are Geist 600 with tight tracking.
- **Checks.** The build fails on any colour that is not OKLCH. Contrast is measured on OKLCH directly, by converting to sRGB and clipping to its gamut.

## Consequences

- Retired accent names (`ember`, `signal`, `tide`, `bloom`, `bone`) fall back to lime when stored settings are read.
- Hex values remain only where a platform format requires them: the web manifest, `theme-color` meta tags, the Capacitor and Tauri background colours, and the app icons. Each matches a palette shade (#000000 is neutral-950, #FAFAFA is neutral-50).
- The font packages changed: `@fontsource-variable/geist` and `@fontsource-variable/geist-mono` were added, and the three previous font packages were removed.
