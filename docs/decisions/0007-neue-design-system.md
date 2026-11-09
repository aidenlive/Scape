# 0007. Neue 2.0.0 with Scape's brand as overrides

Status: Accepted · 2026-11-09 · Brand values superseded by [0012](0012-neutral-oklch-palette.md)

## Context

Station requires a `DESIGN.md` with generated tokens and a drift check wherever there is a UI. Scape already had an editorial identity: warm ink and bone, an ember accent, Instrument Serif display type and Inter.

## Decision

Pin Neue 2.0.0 as the design system (kept copy and checksum in `design/systems/neue/2.0.0/`) and record Scape's brand in `public/design/overrides.json`: fonts, display roles, colour roles for both themes, high-contrast variants, elevation, and product roles Neue lacks (waveform, glass, cover colours, accents, artwork, Studio lanes). A generator writes every token file and fails below WCAG contrast minimums. App code refers to colours only by token name.

## Consequences

- Spacing, radius, motion and elevation now follow Neue; radii and durations shifted slightly from the original values.
- Control boundaries got stronger (`outline-strong` ≥ 3:1), and two light-theme status colours were darkened after the contrast check failed them.
- Changing the look means editing one JSON file and running `make site`.
