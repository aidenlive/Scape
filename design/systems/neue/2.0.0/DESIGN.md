---
version: alpha
name: Neue
release: 2.0.0
updated: 2026-10-04
description: >-
  Neue is an editorial design system for products that are read as much as
  they are used: long-form publishing, reference documentation, and the tool
  screens around them. Paper and hairline: flat surfaces separated by 1px
  rules, with shadow reserved for things that float. One geometric sans (DM
  Sans, 400 and 500) for every human sentence and one monospace (JetBrains
  Mono) for everything machine-authored. Colour codes something (status,
  category, data, syntax) or it is not there; artwork has its own palette.
  Navigation, content and footer share one frame. Structure is measured
  against the container, never the device. Token values below are the light
  theme; the dark theme is an extension block in Colors.

colors:
  # action: the emphasis treatment, a fill inversion reserved for the primary action
  primary:             "oklch(0.18 0 0)"
  primary-hover:       "oklch(0.28 0 0)"
  primary-active:      "oklch(0.12 0 0)"
  on-primary:          "oklch(0.98 0 0)"
  # surfaces
  background:          "oklch(0.965 0 0)"
  surface:             "oklch(1 0 0)"
  surface-2:           "oklch(0.98 0 0)"
  surface-3:           "oklch(0.95 0 0)"
  inverse-surface:     "oklch(0.18 0 0)"
  # ink
  on-surface:          "oklch(0.18 0 0)"
  on-surface-2:        "oklch(0.38 0 0)"
  on-surface-3:        "oklch(0.52 0 0)"
  on-inverse-surface:  "oklch(0.98 0 0)"
  # lines
  outline:             "oklch(0.92 0 0)"
  outline-soft:        "oklch(0.95 0 0)"
  outline-strong:      "oklch(0.62 0 0)"
  # focus and washes
  focus:               "{colors.on-surface}"
  focus-field:         "oklch(0.52 0.19 258)"
  focus-field-halo:    "oklch(0.52 0.19 258 / 0.22)"
  scrim:               "oklch(0.18 0 0 / 0.05)"
  scrim-strong:        "oklch(0.18 0 0 / 0.09)"
  overlay:             "oklch(0.14 0 0 / 0.44)"
  # status
  error:               "oklch(0.52 0.20 25)"
  on-error:            "oklch(1 0 0)"
  success:             "oklch(0.50 0.13 150)"
  warning:             "oklch(0.50 0.11 75)"
  info:                "oklch(0.50 0.16 250)"
  error-surface:       "oklch(0.96 0.02 25)"
  success-surface:     "oklch(0.96 0.02 150)"
  warning-surface:     "oklch(0.96 0.03 75)"
  info-surface:        "oklch(0.96 0.02 250)"
  # category families: ink on its own tint, for badges, dots and filters
  cat-blue:             "oklch(0.45 0.148 255)"
  cat-blue-surface:     "oklch(0.955 0.021 255)"
  cat-sky:              "oklch(0.45 0.088 230)"
  cat-sky-surface:      "oklch(0.955 0.025 230)"
  cat-cyan:             "oklch(0.45 0.076 205)"
  cat-cyan-surface:     "oklch(0.955 0.035 205)"
  cat-teal:             "oklch(0.45 0.078 185)"
  cat-teal-surface:     "oklch(0.955 0.035 185)"
  cat-emerald:          "oklch(0.45 0.1 160)"
  cat-emerald-surface:  "oklch(0.955 0.035 160)"
  cat-green:            "oklch(0.45 0.14 145)"
  cat-green-surface:    "oklch(0.955 0.035 145)"
  cat-lime:             "oklch(0.45 0.112 125)"
  cat-lime-surface:     "oklch(0.955 0.035 125)"
  cat-yellow:           "oklch(0.45 0.092 100)"
  cat-yellow-surface:   "oklch(0.955 0.035 100)"
  cat-amber:            "oklch(0.45 0.094 75)"
  cat-amber-surface:    "oklch(0.955 0.035 75)"
  cat-orange:           "oklch(0.45 0.118 50)"
  cat-orange-surface:   "oklch(0.955 0.025 50)"
  cat-red:              "oklch(0.45 0.15 25)"
  cat-red-surface:      "oklch(0.955 0.021 25)"
  cat-pink:             "oklch(0.45 0.15 355)"
  cat-pink-surface:     "oklch(0.955 0.025 355)"
  cat-purple:           "oklch(0.45 0.15 310)"
  cat-purple-surface:   "oklch(0.955 0.027 310)"
  cat-violet:           "oklch(0.45 0.15 290)"
  cat-violet-surface:   "oklch(0.955 0.021 290)"
  cat-indigo:           "oklch(0.45 0.15 270)"
  cat-indigo-surface:   "oklch(0.955 0.021 270)"
  # code
  code-surface:        "{colors.surface-2}"
  code-gutter:         "oklch(0.52 0 0)"
  code-plain:          "oklch(0.28 0 0)"
  code-comment:        "oklch(0.52 0 0)"
  code-keyword:        "oklch(0.45 0.19 300)"
  code-string:         "oklch(0.45 0.13 150)"
  code-number:         "oklch(0.48 0.15 45)"
  code-function:       "oklch(0.45 0.17 255)"
  code-attr:           "oklch(0.48 0.14 80)"
  code-tag:            "oklch(0.48 0.19 20)"
  code-punctuation:    "oklch(0.55 0 0)"
  code-added:          "oklch(0.48 0.14 150)"
  code-removed:        "oklch(0.52 0.20 25)"
  code-highlight:      "oklch(0.18 0 0 / 0.06)"
  # data
  series-1:            "oklch(0.55 0.160 250)"
  series-2:            "oklch(0.58 0.145 150)"
  series-3:            "oklch(0.58 0.180 25)"
  series-4:            "oklch(0.60 0.125 75)"
  series-5:            "oklch(0.55 0.170 305)"
  series-6:            "oklch(0.60 0.110 195)"
  series-7:            "oklch(0.52 0.140 335)"
  series-8:            "oklch(0.62 0.130 115)"
  chart-grid:          "{colors.outline}"
  chart-axis:          "{colors.outline-strong}"
  chart-label:         "{colors.on-surface-3}"
  chart-track:         "{colors.surface-3}"

typography:
  headline-display:
    fontFamily: DM Sans
    fontSize: 56px
    fontWeight: 500
    lineHeight: 1.05
    letterSpacing: -0.025em
    fontFeature: '"ss01", "cv11"'
  headline-lg:
    fontFamily: DM Sans
    fontSize: 44px
    fontWeight: 500
    lineHeight: 1.1
    letterSpacing: -0.025em
    fontFeature: '"ss01", "cv11"'
  headline-md:
    fontFamily: DM Sans
    fontSize: 32px
    fontWeight: 500
    lineHeight: 1.15
    letterSpacing: -0.015em
    fontFeature: '"ss01", "cv11"'
  headline-sm:
    fontFamily: DM Sans
    fontSize: 22px
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: -0.015em
    fontFeature: '"ss01", "cv11"'
  headline-xs:
    fontFamily: DM Sans
    fontSize: 18px
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: -0.015em
    fontFeature: '"ss01", "cv11"'
  body-lg:
    fontFamily: DM Sans
    fontSize: 18px
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: -0.015em
    fontFeature: '"ss01", "cv11"'
  body-md:
    fontFamily: DM Sans
    fontSize: 17px
    fontWeight: 400
    lineHeight: 1.7
    letterSpacing: 0em
    fontFeature: '"ss01", "cv11"'
  body-sm:
    fontFamily: DM Sans
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: 0em
    fontFeature: '"ss01", "cv11"'
  body-xs:
    fontFamily: DM Sans
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0em
    fontFeature: '"ss01", "cv11"'
  label-lg:
    fontFamily: DM Sans
    fontSize: 15px
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: 0em
    fontFeature: '"ss01", "cv11"'
  label-md:
    fontFamily: DM Sans
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: 0em
    fontFeature: '"ss01", "cv11"'
  label-sm:
    fontFamily: DM Sans
    fontSize: 13px
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: 0em
    fontFeature: '"ss01", "cv11"'
  nav-md:
    fontFamily: DM Sans
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: 0em
    fontFeature: '"ss01", "cv11"'
  caption-md:
    fontFamily: DM Sans
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: 0.06em
    fontFeature: '"ss01", "cv11"'
  mono-md:
    fontFamily: JetBrains Mono
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.65
    letterSpacing: 0em
  mono-sm:
    fontFamily: JetBrains Mono
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: 0.06em
  mono-xs:
    fontFamily: JetBrains Mono
    fontSize: 11px
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: 0.06em

rounded:
  none: 0px
  xs: 6px
  sm: 10px
  md: 16px
  lg: 24px
  xl: 32px
  full: 9999px

spacing:
  # 4px rhythm scale
  s-1: 4px
  s-2: 8px
  s-3: 12px
  s-4: 16px
  s-5: 20px
  s-6: 24px
  s-7: 32px
  s-8: 40px
  s-9: 48px
  s-10: 64px
  s-11: 80px
  s-12: 112px
  # page presentation (the only values that read the viewport)
  gutter: "{spacing.s-4}"
  gutter-md: "{spacing.s-6}"
  gutter-lg: "{spacing.s-7}"
  band-narrow: "{spacing.s-8}"
  band: "{spacing.s-10}"
  # the frame and the columns inside it
  workspace-max: 1280px
  reading: 780px
  reading-min: 536px
  rail: 200px
  rail-min: 164px
  rail-gap: "{spacing.s-9}"
  region: 320px
  region-keep: 280px
  gallery-swatch: 160px
  gallery-card: 280px
  gallery-demo: 340px
  gallery-footer: 160px
  # container thresholds, measured on the frame's content box (derived in Layout)
  overlay-at: 600px
  pair-at: 560px
  toolbar-full-at: 840px
  nav-inline-at: 936px
  rails-at: 960px
  # measures
  measure-narrow: 44ch
  measure: 72ch
  measure-wide: 88ch
  # chrome
  nav-top: 12px
  nav-h: 56px
  nav-stack: 80px
  scroll-offset: 112px
  fab: 56px
  marker: 28px
  dot: 8px
  art-label-min: 240px
  # controls
  control-h-sm: 36px
  control-h: 44px
  control-h-lg: 52px
  field-h: 48px
  row-h: 44px
  control-xs: 20px
  textarea-min: 120px
  menu-w: 260px
  menu-max-h: 320px
  modal-w-sm: 400px
  modal-w: 560px
  modal-w-lg: 720px
  drawer-w: 380px
  sheet-max-h: 640px
  toast-w: 380px
  otp-w: 48px
  otp-h: 56px
  avatar-xs: 28px
  avatar-sm: 36px
  avatar-md: 48px
  avatar-lg: 64px
  hairline: 1px
  rule-thick: 2px
  halo: 3px
  target: 44px
  # icons
  icon-xs: 16px
  icon-sm: 18px
  icon-md: 20px
  icon-lg: 22px
  icon-xl: 24px
  icon-2xl: 32px

components:
  page:
    backgroundColor: "{colors.background}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-md}"
  focus-ring:
    backgroundColor: "{colors.focus}"
    size: "{spacing.rule-thick}"
  field-focus-border:
    backgroundColor: "{colors.focus-field}"
    size: "{spacing.hairline}"
  field-focus-halo:
    backgroundColor: "{colors.focus-field-halo}"
    size: "{spacing.halo}"
  divider:
    backgroundColor: "{colors.outline}"
    height: "{spacing.hairline}"
  divider-soft:
    backgroundColor: "{colors.outline-soft}"
    height: "{spacing.hairline}"
  marker:
    size: "{spacing.marker}"
    rounded: "{rounded.xs}"
    typography: "{typography.mono-sm}"
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface-3}"
  blockquote:
    padding: "0 0 0 {spacing.s-6}"
    typography: "{typography.body-lg}"
    textColor: "{colors.on-surface-2}"

  # buttons
  button:
    height: "{spacing.control-h}"
    padding: "0 {spacing.s-5}"
    rounded: "{rounded.full}"
    typography: "{typography.label-lg}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.on-primary}"
  button-primary-active:
    backgroundColor: "{colors.primary-active}"
    textColor: "{colors.on-primary}"
  button-primary-disabled:
    backgroundColor: "{colors.surface-3}"
    textColor: "{colors.on-surface-3}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
  button-secondary-hover:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.on-surface}"
  button-ghost:
    textColor: "{colors.on-surface}"
  button-ghost-hover:
    backgroundColor: "{colors.scrim}"
  button-ghost-active:
    backgroundColor: "{colors.scrim-strong}"
  button-danger:
    backgroundColor: "{colors.error}"
    textColor: "{colors.on-error}"
  button-icon:
    size: "{spacing.control-h}"
    padding: 0px
    rounded: "{rounded.full}"
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
  button-icon-sm:
    size: "{spacing.control-h-sm}"
  button-sm:
    height: "{spacing.control-h-sm}"
    padding: "0 {spacing.s-4}"
    typography: "{typography.label-md}"
  button-lg:
    height: "{spacing.control-h-lg}"
    padding: "0 {spacing.s-6}"
  back:
    size: "{spacing.control-h}"
    rounded: "{rounded.full}"
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
  fab:
    size: "{spacing.fab}"
    rounded: "{rounded.full}"
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
  fab-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"

  # navigation
  nav-island:
    height: "{spacing.nav-h}"
    padding: "{spacing.s-1} {spacing.s-2}"
    rounded: "{rounded.full}"
    backgroundColor: "{colors.surface}"
  nav-brand:
    height: "{spacing.nav-h}"
    padding: "0 {spacing.s-5} 0 {spacing.s-3}"
    typography: "{typography.label-lg}"
    textColor: "{colors.on-surface}"
  nav-brand-mark:
    size: "{spacing.nav-h}"
    padding: 0px
  nav-link:
    height: "{spacing.target}"
    padding: "0 {spacing.s-4}"
    rounded: "{rounded.full}"
    typography: "{typography.nav-md}"
    textColor: "{colors.on-surface-2}"
  nav-link-hover:
    backgroundColor: "{colors.scrim}"
  nav-link-current:
    backgroundColor: "{colors.surface-3}"
    textColor: "{colors.on-surface}"
    typography: "{typography.label-md}"
  nav-capsule:
    height: "{spacing.nav-h}"
    padding: "{spacing.s-1}"
    rounded: "{rounded.full}"
    backgroundColor: "{colors.surface}"
  nav-icon:
    size: "{spacing.target}"
    rounded: "{rounded.full}"
    textColor: "{colors.on-surface}"
  nav-icon-hover:
    backgroundColor: "{colors.scrim}"
  nav-sheet-item:
    height: "{spacing.row-h}"
    padding: "0 {spacing.s-3}"
    rounded: "{rounded.sm}"
    typography: "{typography.label-md}"
    textColor: "{colors.on-surface}"
  nav-sheet-item-current:
    backgroundColor: "{colors.surface-3}"
    textColor: "{colors.on-surface}"
  nav-sheet-descriptor:
    typography: "{typography.body-xs}"
    textColor: "{colors.on-surface-3}"
  sidebar-link:
    height: "{spacing.row-h}"
    padding: "0 {spacing.s-3}"
    rounded: "{rounded.sm}"
    typography: "{typography.body-xs}"
    textColor: "{colors.on-surface-2}"
  sidebar-link-current:
    backgroundColor: "{colors.surface-3}"
    textColor: "{colors.on-surface}"
    typography: "{typography.label-md}"
  sidebar-group-label:
    padding: "{spacing.s-4} {spacing.s-3} {spacing.s-2}"
    typography: "{typography.mono-xs}"
    textColor: "{colors.on-surface-3}"
  breadcrumb:
    typography: "{typography.body-xs}"
    textColor: "{colors.on-surface-3}"
  breadcrumb-current:
    textColor: "{colors.on-surface}"
  page-title-compact:
    typography: "{typography.label-lg}"
    textColor: "{colors.on-surface}"
  save-state:
    typography: "{typography.body-xs}"
    textColor: "{colors.on-surface-3}"
  pager:
    padding: "{spacing.s-4} {spacing.s-5}"
    rounded: "{rounded.md}"
    backgroundColor: "{colors.background}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-sm}"
  pager-label:
    typography: "{typography.caption-md}"
    textColor: "{colors.on-surface-3}"
  skip-link:
    padding: "{spacing.s-3} {spacing.s-5}"
    rounded: "{rounded.full}"
    typography: "{typography.label-md}"
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
  tablist:
    height: "{spacing.control-h}"
  tab:
    height: "{spacing.control-h-sm}"
    padding: "0 {spacing.s-4}"
    rounded: "{rounded.full}"
    typography: "{typography.nav-md}"
    textColor: "{colors.on-surface-2}"
  tab-selected:
    backgroundColor: "{colors.surface-3}"
    textColor: "{colors.on-surface}"
    typography: "{typography.label-md}"

  # form controls
  input:
    height: "{spacing.field-h}"
    padding: "0 {spacing.s-4}"
    rounded: "{rounded.md}"
    typography: "{typography.body-sm}"
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
  input-group:
    padding: "{spacing.s-1}"
    rounded: "{rounded.md}"
    backgroundColor: "{colors.surface}"
  input-disabled:
    backgroundColor: "{colors.surface-3}"
    textColor: "{colors.on-surface-3}"
  input-readonly:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.on-surface}"
  textarea:
    height: "{spacing.textarea-min}"
    padding: "{spacing.s-4} {spacing.s-5}"
    rounded: "{rounded.md}"
    typography: "{typography.body-sm}"
  prompt:
    height: auto
    padding: "{spacing.s-4} {spacing.s-4} {spacing.s-3} {spacing.s-5}"
    rounded: "{rounded.lg}"
    typography: "{typography.body-md}"
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
  field-label:
    typography: "{typography.label-md}"
    textColor: "{colors.on-surface}"
  field-hint:
    typography: "{typography.body-xs}"
    textColor: "{colors.on-surface-3}"
  field-error:
    typography: "{typography.body-xs}"
    textColor: "{colors.error}"
  checkbox:
    size: "{spacing.control-xs}"
    rounded: "{rounded.xs}"
    backgroundColor: "{colors.surface}"
  checkbox-checked:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
  radio:
    size: "{spacing.control-xs}"
    rounded: "{rounded.full}"
    backgroundColor: "{colors.surface}"
  radio-checked:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
  toggle-track:
    width: "{spacing.target}"
    height: "{spacing.s-6}"
    rounded: "{rounded.full}"
    backgroundColor: "{colors.surface-3}"
  toggle-track-checked:
    backgroundColor: "{colors.primary}"
  toggle-thumb:
    size: "{spacing.s-5}"
    rounded: "{rounded.full}"
    backgroundColor: "{colors.surface}"
  select-trigger:
    height: "{spacing.field-h}"
    padding: "0 {spacing.s-3} 0 {spacing.s-4}"
    rounded: "{rounded.md}"
    typography: "{typography.body-sm}"
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
  select-menu:
    height: "{spacing.menu-max-h}"
    padding: "{spacing.s-2}"
    rounded: "{rounded.md}"
    backgroundColor: "{colors.surface}"
  select-option:
    height: "{spacing.row-h}"
    padding: "0 {spacing.s-3}"
    rounded: "{rounded.sm}"
    typography: "{typography.body-sm}"
    textColor: "{colors.on-surface}"
  select-option-active:
    backgroundColor: "{colors.surface-3}"
    textColor: "{colors.on-surface}"
  select-option-selected:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.on-surface}"
  segmented:
    height: "{spacing.control-h}"
    padding: "{spacing.s-1}"
    rounded: "{rounded.full}"
    backgroundColor: "{colors.surface-2}"
  segmented-item:
    height: "{spacing.control-h-sm}"
    padding: "0 {spacing.s-4}"
    rounded: "{rounded.full}"
    typography: "{typography.label-md}"
    textColor: "{colors.on-surface-2}"
  segmented-item-selected:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
  otp-cell:
    width: "{spacing.otp-w}"
    height: "{spacing.otp-h}"
    rounded: "{rounded.sm}"
    typography: "{typography.headline-sm}"
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"

  # layers
  modal:
    width: "min(92vw, {spacing.modal-w})"
    padding: "{spacing.s-6}"
    rounded: "{rounded.lg}"
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
  modal-sm:
    width: "min(92vw, {spacing.modal-w-sm})"
  modal-lg:
    width: "min(92vw, {spacing.modal-w-lg})"
  modal-backdrop:
    backgroundColor: "{colors.overlay}"
  sheet:
    width: 100%
    height: "min(88dvh, {spacing.sheet-max-h})"
    padding: "{spacing.s-5} {spacing.s-5} {spacing.s-6}"
    rounded: "{rounded.lg} {rounded.lg} {rounded.none} {rounded.none}"
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
  drawer:
    width: "min(88vw, {spacing.drawer-w})"
    padding: "{spacing.s-6} {spacing.s-5}"
    rounded: "{rounded.lg}"
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
  menu:
    width: "{spacing.menu-w}"
    padding: "{spacing.s-2}"
    rounded: "{rounded.md}"
    backgroundColor: "{colors.surface}"
  menu-item:
    height: "{spacing.row-h}"
    padding: "0 {spacing.s-3}"
    rounded: "{rounded.sm}"
    typography: "{typography.body-sm}"
    textColor: "{colors.on-surface}"
  menu-item-hover:
    backgroundColor: "{colors.surface-3}"
    textColor: "{colors.on-surface}"
  menu-item-danger:
    textColor: "{colors.error}"
  tooltip:
    padding: "{spacing.s-2} {spacing.s-3}"
    rounded: "{rounded.xs}"
    typography: "{typography.label-sm}"
    backgroundColor: "{colors.inverse-surface}"
    textColor: "{colors.on-inverse-surface}"
  toast:
    width: "min(92vw, {spacing.toast-w})"
    padding: "{spacing.s-3} {spacing.s-4}"
    rounded: "{rounded.md}"
    typography: "{typography.body-sm}"
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
  accordion-item:
    rounded: "{rounded.md}"
    backgroundColor: "{colors.background}"
  accordion-trigger:
    padding: "{spacing.s-4} {spacing.s-5}"
    typography: "{typography.headline-xs}"
    textColor: "{colors.on-surface}"
  accordion-panel:
    padding: "{spacing.s-4} {spacing.s-5} {spacing.s-6}"
    typography: "{typography.body-sm}"
    textColor: "{colors.on-surface-2}"

  # display
  card:
    padding: "{spacing.s-5}"
    rounded: "{rounded.lg}"
    backgroundColor: "{colors.background}"
    textColor: "{colors.on-surface}"
  pill:
    height: "{spacing.control-h-sm}"
    padding: "0 {spacing.s-4}"
    rounded: "{rounded.full}"
    typography: "{typography.label-sm}"
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
  pill-selected:
    backgroundColor: "{colors.surface-3}"
    textColor: "{colors.on-surface}"
  badge:
    height: "{spacing.s-6}"
    padding: "0 {spacing.s-2}"
    rounded: "{rounded.xs}"
    typography: "{typography.label-sm}"
    backgroundColor: "{colors.surface-3}"
    textColor: "{colors.on-surface-2}"
  badge-blue:
    backgroundColor: "{colors.cat-blue-surface}"
    textColor: "{colors.cat-blue}"
  badge-sky:
    backgroundColor: "{colors.cat-sky-surface}"
    textColor: "{colors.cat-sky}"
  badge-cyan:
    backgroundColor: "{colors.cat-cyan-surface}"
    textColor: "{colors.cat-cyan}"
  badge-teal:
    backgroundColor: "{colors.cat-teal-surface}"
    textColor: "{colors.cat-teal}"
  badge-emerald:
    backgroundColor: "{colors.cat-emerald-surface}"
    textColor: "{colors.cat-emerald}"
  badge-green:
    backgroundColor: "{colors.cat-green-surface}"
    textColor: "{colors.cat-green}"
  badge-lime:
    backgroundColor: "{colors.cat-lime-surface}"
    textColor: "{colors.cat-lime}"
  badge-yellow:
    backgroundColor: "{colors.cat-yellow-surface}"
    textColor: "{colors.cat-yellow}"
  badge-amber:
    backgroundColor: "{colors.cat-amber-surface}"
    textColor: "{colors.cat-amber}"
  badge-orange:
    backgroundColor: "{colors.cat-orange-surface}"
    textColor: "{colors.cat-orange}"
  badge-red:
    backgroundColor: "{colors.cat-red-surface}"
    textColor: "{colors.cat-red}"
  badge-pink:
    backgroundColor: "{colors.cat-pink-surface}"
    textColor: "{colors.cat-pink}"
  badge-purple:
    backgroundColor: "{colors.cat-purple-surface}"
    textColor: "{colors.cat-purple}"
  badge-violet:
    backgroundColor: "{colors.cat-violet-surface}"
    textColor: "{colors.cat-violet}"
  badge-indigo:
    backgroundColor: "{colors.cat-indigo-surface}"
    textColor: "{colors.cat-indigo}"
  badge-dot:
    size: "{spacing.dot}"
    rounded: "{rounded.full}"
  kbd:
    height: "{spacing.s-6}"
    padding: "0 {spacing.s-2}"
    rounded: "{rounded.xs}"
    typography: "{typography.mono-xs}"
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.on-surface-2}"
  callout:
    padding: "{spacing.s-4} {spacing.s-5}"
    rounded: "{rounded.md}"
    backgroundColor: "{colors.background}"
    textColor: "{colors.on-surface}"
  callout-progress:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.on-surface}"
  callout-error:
    backgroundColor: "{colors.error-surface}"
    textColor: "{colors.error}"
  callout-success:
    backgroundColor: "{colors.success-surface}"
    textColor: "{colors.success}"
  callout-warning:
    backgroundColor: "{colors.warning-surface}"
    textColor: "{colors.warning}"
  callout-info:
    backgroundColor: "{colors.info-surface}"
    textColor: "{colors.info}"
  table:
    rounded: "{rounded.md}"
    typography: "{typography.body-xs}"
    backgroundColor: "{colors.background}"
    textColor: "{colors.on-surface}"
  table-header:
    padding: "{spacing.s-4}"
    typography: "{typography.caption-md}"
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.on-surface-3}"
  table-cell:
    padding: "{spacing.s-4}"
  avatar:
    size: "{spacing.avatar-md}"
    rounded: "{rounded.full}"
    typography: "{typography.label-md}"
    backgroundColor: "{colors.surface-3}"
    textColor: "{colors.on-surface-2}"
  avatar-xs:
    size: "{spacing.avatar-xs}"
  avatar-sm:
    size: "{spacing.avatar-sm}"
  avatar-lg:
    size: "{spacing.avatar-lg}"
  code-inline:
    padding: "0 {spacing.s-1}"
    rounded: "{rounded.xs}"
    typography: "{typography.mono-md}"
    backgroundColor: "{colors.code-surface}"
    textColor: "{colors.on-surface}"
  code-block:
    padding: "{spacing.s-4} 0"
    rounded: "{rounded.md}"
    typography: "{typography.mono-md}"
    backgroundColor: "{colors.code-surface}"
    textColor: "{colors.code-plain}"
  code-toolbar:
    height: "{spacing.control-h-sm}"
    padding: "0 {spacing.s-3} 0 {spacing.s-4}"
    typography: "{typography.mono-xs}"
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.on-surface-3}"
  code-gutter:
    backgroundColor: "{colors.code-surface}"
    textColor: "{colors.code-gutter}"
  code-line-highlight:
    backgroundColor: "{colors.code-highlight}"
  syntax-comment:
    backgroundColor: "{colors.code-surface}"
    textColor: "{colors.code-comment}"
  syntax-keyword:
    backgroundColor: "{colors.code-surface}"
    textColor: "{colors.code-keyword}"
  syntax-string:
    backgroundColor: "{colors.code-surface}"
    textColor: "{colors.code-string}"
  syntax-number:
    backgroundColor: "{colors.code-surface}"
    textColor: "{colors.code-number}"
  syntax-function:
    backgroundColor: "{colors.code-surface}"
    textColor: "{colors.code-function}"
  syntax-attr:
    backgroundColor: "{colors.code-surface}"
    textColor: "{colors.code-attr}"
  syntax-tag:
    backgroundColor: "{colors.code-surface}"
    textColor: "{colors.code-tag}"
  syntax-punctuation:
    backgroundColor: "{colors.code-surface}"
    textColor: "{colors.code-punctuation}"
  syntax-added:
    backgroundColor: "{colors.code-surface}"
    textColor: "{colors.code-added}"
  syntax-removed:
    backgroundColor: "{colors.code-surface}"
    textColor: "{colors.code-removed}"
  scroll-region:
    rounded: "{rounded.md}"

  # feedback
  skeleton:
    rounded: "{rounded.sm}"
    backgroundColor: "{colors.surface-3}"
  spinner:
    size: "{spacing.icon-xs}"
  progress-track:
    height: "{spacing.s-1}"
    rounded: "{rounded.full}"
    backgroundColor: "{colors.surface-3}"
  progress-fill:
    height: "{spacing.s-1}"
    rounded: "{rounded.full}"
    backgroundColor: "{colors.primary}"
  empty-state:
    width: "{spacing.measure-narrow}"
    padding: "{spacing.s-9} {spacing.s-5}"
    textColor: "{colors.on-surface-2}"

  # data visualisation
  chart:
    typography: "{typography.body-xs}"
    backgroundColor: "{colors.surface}"
    textColor: "{colors.chart-label}"
  chart-gridline:
    height: "{spacing.hairline}"
    backgroundColor: "{colors.chart-grid}"
  chart-axis:
    height: "{spacing.hairline}"
    backgroundColor: "{colors.chart-axis}"
  chart-track:
    backgroundColor: "{colors.chart-track}"
  chart-tooltip:
    padding: "{spacing.s-2} {spacing.s-3}"
    rounded: "{rounded.xs}"
    typography: "{typography.label-sm}"
    backgroundColor: "{colors.inverse-surface}"
    textColor: "{colors.on-inverse-surface}"
  chart-series-1:
    backgroundColor: "{colors.series-1}"
  chart-series-2:
    backgroundColor: "{colors.series-2}"
  chart-series-3:
    backgroundColor: "{colors.series-3}"
  chart-series-4:
    backgroundColor: "{colors.series-4}"
  chart-series-5:
    backgroundColor: "{colors.series-5}"
  chart-series-6:
    backgroundColor: "{colors.series-6}"
  chart-series-7:
    backgroundColor: "{colors.series-7}"
  chart-series-8:
    backgroundColor: "{colors.series-8}"
---

# Neue

## Overview

Neue is one design system for two jobs that usually get two systems:

- A **reading surface**: long-form articles, documentation and reference.
- A **working surface**: the tools and product screens around it.

Prose gets a measured column and generous leading. Reference gets hairline rules, monospace labels and dense rows. The two share a page without fighting.

Six theses decide everything else:

- **Paper and hairline.** Surfaces are flat, separated by 1px rules. A shadow means the element floats: navigation, popovers, sheets, drawers, dialogs. Nothing else casts one.
- **One voice, two temperaments.** DM Sans at 400 and 500 carries every human sentence. JetBrains Mono carries what a machine wrote or reads: token names, code, keys, IDs, section numbers.
- **Colour codes something.** Neutral surfaces carry four kinds of colour: status, category, data and syntax. Artwork has its own palette and never touches controls. Rainbow strips and colour for flavour do not exist here.
- **One inversion per view.** The primary action is the only filled, inverted action. Checked controls and progress share the fill but never its shape. Current location and selection use a wash and a heavier weight.
- **One frame.** Navigation, page content and footer share one maximum width and one gutter, so their edges line up at every width.
- **Measure the space, not the device.** Every structural decision resolves from the width of the container. Every threshold is derived and written down.

### How to read this file

This file follows the [DESIGN.md format](https://github.com/google-labs-code/design.md) and lints clean with `npx @google/design.md lint` in both themes.

- **The frontmatter is normative.** It carries every value the format can express. A reference such as `{colors.surface}` resolves at build time.
- **Extension blocks carry the rest.** Fenced blocks tagged `yaml-extension` hold the dark theme and aliases, fluid type, regions and shells, primitives, density and environment, elevation and z-index, motion and timings, artwork and its labels, and component borders. They are machine-read and normative. Each top-level key appears in exactly one block. No example uses a plain `yaml` fence, because the format reads those as tokens.
- **Prose explains how to apply values.** It never introduces a value a build needs.
- **CSS snippets** use the names the official `css-vars` export emits (`--color-*`, `--spacing-*`, `--rounded-*`), plus two values the build computes: `--gutter` and `--type-<role>-size`.

### Glossary

| Term | Means |
|---|---|
| **Token** | A named value in the frontmatter or an extension block. The only legal source of a visual value. |
| **Role** | A token named for its job (`surface-2`, `outline-strong`), never for its appearance. |
| **Surface** | A colour role for a background plane. Not a screen. |
| **View** | One screen or page with one job. |
| **Frame** | The shared maximum width (`workspace-max`) and gutter used by navigation, content and footer. |
| **Disclosure level** | L1 glance (title, status), L2 scan (a few details and the primary action), L3 full detail. |
| **Region** | One of seven structural slots: `banner`, `navigation`, `toolbar`, `content`, `panel`, `inspector`, `footer`. |
| **Shell** | A named set of regions. Six exist; a view picks one. |
| **Primitive** | A layout component that arranges children and does nothing else. |
| **Threshold** | A container width at which a region or component changes representation. Each one is derived. |
| **Island** | One of the three parts of the navigation row: brand, links, utilities. |
| **Capsule** | The utilities island: bare icon buttons in one pill. |
| **Family** | A category colour: an ink and a tint of one hue. |
| **Marker** | A section or step number in a light-bordered box. |
| **Hit area** | The region that accepts pointer or touch. Always at least `target`. |

### Audience

| Who | What they need |
|---|---|
| **Readers**, often on a phone | Immediate legibility, no layout shift, a theme matching the OS on first paint |
| **Writers and editors**, publishing through a CMS | A prose contract: any heading, list, quote, table, figure or code block renders correctly with no classes |
| **Product engineers** | Complete tokens, named states, keyboard contracts and a layout kit that removes per-page layout CSS |
| **AI agents** generating UI from this file alone | Machine-readable values, one name per concept, rules rather than examples |
| **Assistive-technology users** | AA contrast in both themes, visible focus, full keyboard operation, no meaning carried by colour alone |

Assumed environment: evergreen browsers with `oklch()`, custom properties, container queries, `:focus-visible`, `:has()`, `dvh`, `prefers-reduced-motion` and `forced-colors`. Nothing requires a component library or a runtime.

**Test widths.** Every page and component is checked at 320, 390, 600, 768, 1023, 1024, 1180, 1280, 1440, 1600 and 1928 px, plus a 360 px panel inside a wide window, in both themes.

## Colors

The palette is defined in OKLCH, so the grey ramp is perceptually even and the dark theme is a lightness inversion. The linter and the CSS export convert to sRGB for tools that need it.

### Roles

| Role | Use | Never use for |
|---|---|---|
| `background` | The page field | Cards, inputs |
| `surface` | Cards, navigation islands, inputs, menus, dialogs | The full page |
| `surface-2` | Recessed wells: code, table headers, segmented tracks | Anything that should read as raised |
| `surface-3` | The current and selected wash; tracks, disabled fills, skeletons | Text backgrounds in prose |
| `inverse-surface` / `on-inverse-surface` | Tooltips | Buttons or chips |
| `on-surface` | Body text, headings, meaningful icons | Decoration |
| `on-surface-2` | Secondary copy, inactive navigation | Body text at 14 px or smaller on `surface-3` |
| `on-surface-3` | Captions, placeholders, mono labels, markers, disabled text | Anything the reader must act on |
| `outline` | Structural hairlines: cards, dividers, islands, table rules | The boundary of a control |
| `outline-soft` | Rules inside a table or list | Any boundary |
| `outline-strong` | The boundary of every control | Prose dividers |
| `primary` / `on-primary` | The primary action, checked controls, progress, skip link | Current location, selection, tooltips |
| `focus` | The 2 px ring on buttons, links and composite widgets | Text fields |
| `focus-field` / `focus-field-halo` | The focused text field's border and soft halo | Anything else |
| `error` `success` `warning` `info` and `*-surface` | Status text, icons and callouts | Categories, decoration |
| `cat-*` / `cat-*-surface` | Category badges, dots, filters, avatars | Status, decoration |
| `series-1…8` | Data series | Anything that is not a chart |

### Rules that are easy to get wrong

**The control boundary is `outline-strong`.** `outline` measures 1.27:1 against `surface` and identifies no control. Every control a user must find and operate uses `outline-strong`, at least 3.15:1 everywhere.

**The inversion belongs to the primary action.** Checked checkboxes, radios and toggles also fill with `primary`; they are 20 px boxes, circles and tracks, never capsules with a label, so they cannot be mistaken for it. Current navigation, selected tabs and selected filters take the `surface-3` wash and weight 500. Tooltips use `inverse-surface`.

**Text fields focus in colour.** A focused field swaps its border to `focus-field` and adds a 3 px `focus-field-halo`: a hue against a neutral page, not a black ring around a box. Buttons and links keep the 2 px `focus` ring.

**Status colour is never alone.** Every status use pairs the hue with an icon, a label or both.

**No decorative colour.** Interface colour codes a status, a category, a data series or syntax. A rainbow strip, a tinted section added for variety, or a coloured icon for flavour is a defect. Where a page shows categories, they are coloured; where it shows nothing that colour can code, it stays calm.

### Category families

Fifteen families, each an ink on its own tint, checked at 4.5:1 in both themes by the linter through the `badge-*` components.

| Order | Family | Use when |
|---|---|---|
| 1–11 | indigo · teal · pink · lime · violet · cyan · orange · purple · sky · emerald · yellow | Always available |
| 12–15 | blue · green · amber · red | Only on views that show no status, because they share hues with status |

A category keeps its family everywhere it appears: badge, dot, avatar ring, filter and chart series. The mapping is written once in the product's data. A view shows at most eight families at once; beyond that, group them.

### Dark theme

The dark theme overrides roles by name. Roles defined as references follow their source. Series hues are not overridden; each clears 3:1 against both page fields in both themes.

```yaml-extension
themes:
  dark:
    primary:             "oklch(0.97 0 0)"
    primary-hover:       "oklch(0.90 0 0)"
    primary-active:      "oklch(1 0 0)"
    on-primary:          "oklch(0.17 0 0)"
    background:          "oklch(0.14 0 0)"
    surface:             "oklch(0.18 0 0)"
    surface-2:           "oklch(0.21 0 0)"
    surface-3:           "oklch(0.24 0 0)"
    inverse-surface:     "oklch(0.95 0 0)"
    on-inverse-surface:  "oklch(0.18 0 0)"
    on-surface:          "oklch(0.97 0 0)"
    on-surface-2:        "oklch(0.80 0 0)"
    on-surface-3:        "oklch(0.68 0 0)"
    outline:             "oklch(0.28 0 0)"
    outline-soft:        "oklch(0.24 0 0)"
    outline-strong:      "oklch(0.54 0 0)"
    focus-field:         "oklch(0.72 0.13 258)"
    focus-field-halo:    "oklch(0.72 0.13 258 / 0.28)"
    scrim:               "oklch(1 0 0 / 0.07)"
    scrim-strong:        "oklch(1 0 0 / 0.12)"
    overlay:             "oklch(0.08 0 0 / 0.64)"
    error:               "oklch(0.72 0.17 25)"
    on-error:            "oklch(0.17 0 0)"
    success:             "oklch(0.78 0.16 150)"
    warning:             "oklch(0.83 0.13 75)"
    info:                "oklch(0.76 0.13 250)"
    error-surface:       "oklch(0.26 0.06 25)"
    success-surface:     "oklch(0.26 0.05 150)"
    warning-surface:     "oklch(0.26 0.05 75)"
    info-surface:        "oklch(0.26 0.05 250)"
    cat-blue:             "oklch(0.86 0.07 255)"
    cat-blue-surface:     "oklch(0.29 0.06 255)"
    cat-sky:              "oklch(0.86 0.086 230)"
    cat-sky-surface:      "oklch(0.29 0.058 230)"
    cat-cyan:             "oklch(0.86 0.11 205)"
    cat-cyan-surface:     "oklch(0.29 0.048 205)"
    cat-teal:             "oklch(0.86 0.11 185)"
    cat-teal-surface:     "oklch(0.29 0.05 185)"
    cat-emerald:          "oklch(0.86 0.11 160)"
    cat-emerald-surface:  "oklch(0.29 0.06 160)"
    cat-green:            "oklch(0.86 0.11 145)"
    cat-green-surface:    "oklch(0.29 0.06 145)"
    cat-lime:             "oklch(0.86 0.11 125)"
    cat-lime-surface:     "oklch(0.29 0.06 125)"
    cat-yellow:           "oklch(0.86 0.11 100)"
    cat-yellow-surface:   "oklch(0.29 0.06 100)"
    cat-amber:            "oklch(0.86 0.11 75)"
    cat-amber-surface:    "oklch(0.29 0.06 75)"
    cat-orange:           "oklch(0.86 0.084 50)"
    cat-orange-surface:   "oklch(0.29 0.06 50)"
    cat-red:              "oklch(0.86 0.074 25)"
    cat-red-surface:      "oklch(0.29 0.06 25)"
    cat-pink:             "oklch(0.86 0.084 355)"
    cat-pink-surface:     "oklch(0.29 0.06 355)"
    cat-purple:           "oklch(0.86 0.092 310)"
    cat-purple-surface:   "oklch(0.29 0.06 310)"
    cat-violet:           "oklch(0.86 0.074 290)"
    cat-violet-surface:   "oklch(0.29 0.06 290)"
    cat-indigo:           "oklch(0.86 0.068 270)"
    cat-indigo-surface:   "oklch(0.29 0.06 270)"
    code-surface:        "oklch(0.16 0 0)"
    code-gutter:         "oklch(0.60 0 0)"
    code-plain:          "oklch(0.90 0 0)"
    code-comment:        "oklch(0.65 0 0)"
    code-keyword:        "oklch(0.78 0.14 300)"
    code-string:         "oklch(0.82 0.15 150)"
    code-number:         "oklch(0.83 0.13 60)"
    code-function:       "oklch(0.80 0.13 255)"
    code-attr:           "oklch(0.86 0.14 90)"
    code-tag:            "oklch(0.76 0.15 20)"
    code-punctuation:    "oklch(0.70 0 0)"
    code-added:          "oklch(0.80 0.15 150)"
    code-removed:        "oklch(0.75 0.16 25)"
    code-highlight:      "oklch(1 0 0 / 0.07)"
aliases:
  # Organisation vocabulary → Neue role, emitted as var() references
  border:         outline
  text:           on-surface
  text-secondary: on-surface-2
  text-muted:     on-surface-3
```

The theme follows `prefers-color-scheme` on first paint; a persisted choice overrides it. `color-scheme` is set to match so form controls and scrollbars follow.

### Verification

`check-design.mjs` lints this file as written (light) and again with `themes.dark` substituted (dark). The linter measures every component pairing `textColor` with `backgroundColor` against 4.5:1, so every text pair, syntax colour, status callout and category badge is checked in both themes on every build.

The checker also measures the pairs the linter cannot see, against 3:1:

| Pair | Light | Dark |
|---|---|---|
| `outline-strong` on `surface` | 3.64 | 3.72 |
| `outline-strong` on `background` | 3.29 | 3.93 |
| `outline-strong` on `surface-2` | 3.44 | 3.50 |
| `outline-strong` on `surface-3` (worst case) | 3.15 | 3.25 |
| `focus-field` on `surface` | 5.67 | 7.55 |
| `focus` on `surface` | 18.81 | 17.24 |
| `series-1…8` on `background` and `surface` (lowest) | 3.21 | 3.16 |

Under `prefers-contrast: more`, hairlines thicken to `outline-strong` and `on-surface-3` text rises to `on-surface-2`. Under `forced-colors: active`, backgrounds and shadows drop, borders become `CanvasText`, and every focus indicator becomes `2px solid Highlight`.

## Typography

### Families

- **DM Sans**, weights 400 and 500 only. Fallback: `-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`. Every role sets `"ss01", "cv11"` for the single-storey `a`.
- **JetBrains Mono**, weights 400 and 500. Fallback: `ui-monospace, SFMono-Regular, Menlo, monospace`.

Both are self-hosted with `font-display: swap`. Every numeric column, timer, counter and metric sets `font-variant-numeric: tabular-nums`.

### Scale

| Token | Size | Weight | Line height | Tracking | Applied to |
|---|---|---|---|---|---|
| `headline-display` | 56 px, fluid | 500 | 1.05 | −0.025em | Page title, one per page |
| `headline-lg` | 44 px, fluid | 500 | 1.10 | −0.025em | Article title in prose |
| `headline-md` | 32 px, fluid | 500 | 1.15 | −0.015em | Section title (h2) |
| `headline-sm` | 22 px | 500 | 1.25 | −0.015em | Subsection (h3), card title |
| `headline-xs` | 18 px | 500 | 1.30 | −0.015em | h4, dialog title, accordion trigger, empty-state title |
| `body-lg` | 18 px | 400 | 1.55 | −0.015em | Dek under a page title, blockquote |
| `body-md` | 17 px | 400 | 1.70 | 0 | Prose |
| `body-sm` | 15 px | 400 | 1.55 | 0 | Interface default: inputs, menu items, rows |
| `body-xs` | 14 px | 400 | 1.50 | 0 | Table cells, hints, descriptors, footnotes |
| `label-lg` | 15 px | 500 | 1.20 | 0 | Default button, brand name |
| `label-md` | 14 px | 500 | 1.20 | 0 | Field label, small button, current navigation item |
| `label-sm` | 13 px | 500 | 1.20 | 0 | Pill, badge, tooltip |
| `nav-md` | 14 px | 400 | 1.20 | 0 | Navigation links and tabs at rest |
| `caption-md` | 12 px | 500 | 1.40 | +0.06em | Eyebrows, table headers, pager labels (uppercase) |
| `mono-md` | 13 px | 400 | 1.65 | 0 | Code |
| `mono-sm` | 12 px | 500 | 1.40 | +0.06em | Markers, keyboard hints |
| `mono-xs` | 11 px | 500 | 1.40 | +0.06em | Token names, code toolbar, group labels |

Hierarchy comes from size, weight (400 or 500), colour and space. Every view uses at least three levels; a heading that is not loud enough is the wrong size or in the wrong amount of space, never bolder. `nav-md` and `label-md` share a size so the current item gains weight without shifting width.

**Type and space.** Space is a 4 px grid. Type sizes are optical, chosen for DM Sans, not snapped to 4. They meet at the control: every control height is on the space scale, and every interface role centres inside it.

### Line height and tracking

| Band | Line height | Roles |
|---|---|---|
| Display | 1.05–1.30 | `headline-*` |
| Reading | 1.50–1.70 | `body-*`, `mono-md` |
| Interface | 1.20–1.40 | `label-*`, `nav-md`, `caption-md`, `mono-sm`, `mono-xs` |

- Negative tracking scales with size: −0.025em above 32 px, −0.015em from 18 to 32 px, 0 below.
- Positive tracking and uppercase belong only to `caption-md`, `mono-sm` and `mono-xs`.
- Headings are never uppercase, never tracked out, never bold.
- The smallest size is 11 px: mono, uppercase, three words at most.

### Fluid headlines

The frontmatter `fontSize` is the ceiling. The build emits `--type-<role>-size` as `clamp(min, fluid, max)`. Fluid type is page-level presentation, so it is one of the few places `vw` is used.

```yaml-extension
fluid-type:
  headline-display: { min: 36px, fluid: 8vw }
  headline-lg:      { min: 32px, fluid: 6vw }
  headline-md:      { min: 26px, fluid: 4vw }
```

### Prose defaults

Authors write markup, not classes. Inside a prose container:

- `p`, `li` and `blockquote` cap at `measure`. Prose sets `text-wrap: pretty`; headings set `text-wrap: balance`, so no heading ends on one stranded word.
- Heading spacing comes from the vertical-rhythm table in Layout, never from author margins.
- `blockquote` is set in `body-lg` `on-surface-2`, inset by `s-6`, with a hanging open-quote glyph. It has no rule or bar on any edge.
- Lists use `s-2` between items.
- `hr` renders as `divider`.
- Links are underlined in prose (`text-underline-offset: 0.15em`). They are not underlined in navigation, where position identifies them.

### Section markers

Every section, chapter or step number appears in a `marker`: a `mono-sm` numeral in `on-surface-3`, centred in a 28 px box with an `outline` border and `xs` radius. The marker sits before the heading on its first line, vertically centred on it, `s-3` away, and is never larger or louder than the heading.

```
┌───┐
│ 3 │  Layout
└───┘
```

The section sign is never printed, in headings, contents lists, cross-references or footers. A cross-reference reads "see 3, Layout" or links the heading text. Numbers never appear in filled badges, coloured shapes or oversized outlined numerals.

## Layout

### One frame

Navigation, every page container and the footer share one frame:

```css
.frame { width: 100%; max-width: calc(var(--spacing-workspace-max) + 2 * var(--gutter)); margin-inline: auto; padding-inline: var(--gutter); container: frame / inline-size; }
```

- **The edges line up.** The brand island's outer edge is the content's start edge. The utility capsule's outer edge is the content's end edge. The footer shares both.
- **Narrower content starts at the frame's start edge.** A reading column or a form aligns to the start of the frame and leaves surplus width at the end, which is margin, not dead space. A page never gives itself its own narrower, centred container.
- **Wide content stays in the frame.** Galleries, tables, code and artwork use the full frame width. The working area of a canvas, map or timeline is not a page container and may run edge to edge beneath the framed navigation.

### Page presentation

`--gutter` and the band step are the only values that read the viewport, because they belong to the page itself:

| Page width | `--gutter` | Band (section, page header, footer spacing) |
|---|---|---|
| < 600 px | `gutter` (16) | `band-narrow` (40) |
| 600–1023 px | `gutter-md` (24) | `band-narrow` (40) |
| ≥ 1024 px | `gutter-lg` (32) | `band` (64) |

This narrow step is defined once and used everywhere. No page or section sets its own narrow padding.

### Thresholds

Structure is decided by `@container` queries on the frame's content box. Each threshold is derived from the content that breaks there; a product that changes the content re-derives it.

| Token | Value | Changes | Derivation |
|---|---|---|---|
| `overlay-at` | 600 px | A released region becomes an overlay instead of a sheet | `region` (320) + `region-keep` (280): the overlay still leaves 280 px of page visible beside it |
| `pair-at` | 560 px | Paired fields share a row | Two fields at their 268 px minimum + `s-6` = 560 |
| `toolbar-full-at` | 840 px | Filters show inline instead of behind one "Filters" button | Search (240) + three filters (3 × 120) + More (96) + view switch (96) + four `s-3` gaps (48) = 840 |
| `nav-inline-at` | 936 px | The navigation row shows its links | The links island is centred, so both outer tracks need the wider outer island: 2 × brand (148) + links for the reference taxonomy (560) + two `s-8` gaps (80) = 936. Measured widths live in `regions.navigation.fit`; re-measure for a different taxonomy |
| `rails-at` | 960 px | The reading shell docks both rails | 2 × `rail-min` (328) + 2 × `rail-gap` (96) + `reading-min` (536) = 960 |

At a 1024 px page, the content box is 960 px, so the reading shell's rails dock exactly when the page gutter reaches `gutter-lg`.

### The 4 px rhythm

| Token | Value | Role |
|---|---|---|
| `s-1` | 4 px | Control insets, capsule padding |
| `s-2` | 8 px | Icon to label, label to field, gap between small buttons |
| `s-3` | 12 px | Related controls in a row, marker to heading |
| `s-4` | 16 px | Dense card interior, narrow gutter |
| `s-5` | 20 px | Default card interior, field padding |
| `s-6` | 24 px | Between subsection blocks, region gap |
| `s-7` | 32 px | Heading to content, wide gutter |
| `s-8` | 40 px | Between subsections, narrow band, gap between nav islands |
| `s-9` | 48 px | Rail gap |
| `s-10` | 64 px | Wide band |
| `s-11` | 80 px | Space inside artwork compositions |
| `s-12` | 112 px | Major breaks |

A gap that is not on this scale is a bug. Two exceptions, both inside controls: 2 px optical nudges for icon baselines, and the 2 px inner gap of the segmented track.

### Vertical rhythm

Blocks declare no outer margin; the container declares the gap. Space above a heading is always larger than space below it.

| Between | Gap |
|---|---|
| Section and section | The band step; a `divider` between (none above the first) |
| Section heading and its first block | `s-7` |
| Subsection and subsection | `s-8` |
| Heading and its paragraph | `s-4` |
| Paragraph and paragraph | `s-5` |
| Label and field; field and its hint or error | `s-2` |
| Field and field | `s-5` |
| Last field and the actions row | `s-7` |

Anchor targets set `scroll-margin-top: var(--spacing-scroll-offset)` (`nav-stack` + `s-7`), so a deep-linked heading lands below the navigation.

### Alignment

- **One gap per group.** Two gaps on one axis mean two groups.
- **Icons align to cap height**, `s-2` from their label, centred as one unit with it.
- **Numbers right-align, text start-aligns, nothing centres in a table.**
- **Hairlines land on device pixels:** exactly 1 px, or 2 px for the focus ring.
- **Nested radius:** the inner radius is the outer minus the padding between them, snapped up to a token.
- **Media reserves its box** with `aspect-ratio` (16/9 figures, 16/10 card media), never a fixed height.
- **Empty states and display headlines** are the only centred blocks.
- **No side stripes.** No element carries a border, inset shadow or bar on only its start or end edge. Current and selected states use a wash and weight; groups use space; callouts use a full outline.
- **No card inside a card.** Inside a card, group with space, type and plain rows.

### Containers and measures

| Token | Width | Contents |
|---|---|---|
| `workspace-max` | 1280 px | The frame: navigation, page content, footer |
| `reading` | 780 px | Prose, forms, page headers, start-aligned in the frame |
| `reading-min` | 536 px | Narrowest reading column beside rails (about 63ch of `body-md`) |
| `rail` / `rail-min` | 200 / 164 px | Both reading-shell rails |
| `region` | 320 px | Panel and inspector |
| `measure-narrow` | 44ch | Deks, empty states, callout bodies |
| `measure` | 72ch | Hard cap on paragraph line length |
| `measure-wide` | 88ch | Tables, code, logs |

### Page header and hero

```
┌───┐
│ 2 │  Eyebrow                                              ┌──────────┐
└───┘                                                       │ artwork  │
Page title, at most two lines                               │          │
One sentence of dek, at most two lines                      └──────────┘
[Primary]  [Secondary]
──────────────────────────────────────────────────────────────────────── next section starts here
```

- A page header holds at most: an optional marker or eyebrow, the title (`headline-display`), one dek sentence (`body-lg`, `measure-narrow`), up to two actions with one primary, and one artwork. No stats, logo walls, badge stacks or second paragraph.
- Its top padding is the band step, like every section. It never fills the first screen: the next section's heading is visible at every test width.
- Directly beneath sits the strongest content: the core idea, the product in use, or the first chapter. Never a row of metric tiles.

**Working views** put the title and actions on one row, with the toolbar directly below on the same edges:

```
(←)  Components   · ✓ Saved                                [Share]  [Publish]
[⌕ Search .................]  [Status ▾] [Owner ▾] [Type ▾] [More ▾]   [▦ ▤]
```

- Title at the start, actions at the end, vertically centred on the title.
- Search, up to three filters, "More" (showing the active count) and the view switch share one row. No control sits alone in a row.
- In a container narrower than `toolbar-full-at`, filters collapse to one "Filters" button with the active count, and secondary actions move to an overflow circle.

### Regions and how they resolve

```yaml-extension
regions:
  banner:     { role: banner,        edge: top,    height: "{spacing.s-8}",  narrow: inline }
  navigation: { role: navigation,    edge: top,    height: "{spacing.nav-h}", narrow: split, fit: { brand: 148px, links: 560px, capsule: 112px, gap: "{spacing.s-8}" } }
  toolbar:    { role: toolbar,       edge: top,    height: "{spacing.s-10}", overflow: collapse }
  content:    { role: main,          edge: fill,   keep: "{spacing.reading-min}", overflow: scroll }
  panel:      { role: complementary, edge: start,  width: "{spacing.region}", priority: 60, overflow: scroll }
  inspector:  { role: complementary, edge: end,    width: "{spacing.region}", priority: 40, overflow: scroll }
  footer:     { role: contentinfo,   edge: bottom, overflow: wrap }
ladder: [docked, overlay, sheet]
resolve: >-
  For the frame's content width W: start with every side region docked.
  While the docked widths plus content.keep plus one s-6 gap per docked
  region exceed W, move the lowest-priority docked side region down one
  rung. A released region is an overlay from its own edge when W is at
  least overlay-at, and a sheet below it. The banner becomes an inline line
  below overlay-at. The navigation splits into a top bar and two bottom
  circles below nav-inline-at. In the reading shell, panel and inspector
  are rails at rail width that dock together from rails-at; below it the
  panel moves into the menu sheet and the inspector becomes a disclosure at
  the top of the content. Nothing is ever hidden.
```

The table follows from that rule; the checker recomputes it.

| Shell | < 600 | 600–879 | 880–1223 | ≥ 1224 |
|---|---|---|---|---|
| `app` · inspector | sheet | overlay | docked | docked |
| `browse` · panel | sheet | overlay | docked | docked |
| `canvas` · panel, inspector | sheet, sheet | overlay, overlay | docked, overlay | docked, docked |

880 = `reading-min` 536 + `s-6` 24 + `region` 320. 1224 = 536 + 2 × 320 + 2 × 24.

**The product decides whether a region is open; the shell decides how an open region presents.** A released region keeps its accessible name, role and order, and slides from its own edge.

### Shells

| Shell | Regions | Job | Content budget | Disclosure |
|---|---|---|---|---|
| `site` | banner · navigation · content · footer | Persuade, then convert | One message per screen-height | L1 |
| `reading` | navigation · panel · content · inspector · footer | Explain | One concept per heading | L3 |
| `browse` | navigation · panel · toolbar · content · footer | Find one item, then read it | One list, one record | L1 list, L2–L3 record |
| `app` | navigation · toolbar · content · inspector · footer | Monitor, then act | Most-checked data first | L1 → L2 |
| `canvas` | navigation · toolbar · content · panel · inspector | Edit one artefact | The artefact first; tools when needed | L2 |
| `focus` | content · panel | Complete one task | One decision per step | L2 |

```yaml-extension
shells:
  site:    [banner, navigation, content, footer]
  reading: [navigation, panel, content, inspector, footer]
  browse:  [navigation, panel, toolbar, content, footer]
  app:     [navigation, toolbar, content, inspector, footer]
  canvas:  [navigation, toolbar, content, panel, inspector]
  focus:   [content, panel]
```

A shell is declared with one attribute: `<body data-shell="reading">`.

### The reading shell

The documentation layout. `panel` is the documentation tree; `inspector` is "On this page".

```
≥ rails-at (960 px content box)
| docs tree |   | reading 536–780 px            |   | on this page |
| 164–200   |48 | start-aligned, prose ≤ 72ch   |48 | 164–200      |

< rails-at
| [On this page ▾]  (disclosure, first in the column)          |
| reading, start-aligned                                       |
docs tree → the menu sheet
```

```css
.reading-shell { display: grid; gap: var(--spacing-rail-gap); grid-template-columns: minmax(0, var(--spacing-reading)); justify-content: start; }
@container frame (min-width: 960px) {   /* --spacing-rails-at */
  .reading-shell {
    grid-template-columns:
      minmax(var(--spacing-rail-min), var(--spacing-rail))
      minmax(var(--spacing-reading-min), var(--spacing-reading))
      minmax(var(--spacing-rail-min), var(--spacing-rail));
  }
}
```

- At the full frame: 200 + 48 + 780 + 48 + 200 = 1276 px, inside 1280.
- The reading track never drops below `reading-min`; the rails compress first.
- Here `panel` and `inspector` take rail widths, not `region`.
- Rail titles truncate to one line. Both rails are sticky at `scroll-offset` and scroll on their own.

### Primitives

Primitives arrange children and do nothing else. Every knob is a custom property, so `<div class="l-grid" style="--min: 320px">` needs no new class.

```yaml-extension
primitives:
  frame:     { arranges: "the shared max width and gutter",               knobs: [] }
  stack:     { arranges: "children vertically",                           knobs: [gap, align] }
  row:       { arranges: "children horizontally, wrapping",               knobs: [gap, align, justify] }
  grid:      { arranges: "cells, count derived from a cell minimum",      knobs: [min, gap, min-columns] }
  split:     { arranges: "aside plus content, stacking intrinsically",    knobs: [aside, threshold] }
  switcher:  { arranges: "equal peers, all across or all stacked",        knobs: [threshold] }
  cluster:   { arranges: "short items side by side, wrapping as a group", knobs: [gap] }
  media:     { arranges: "one child, aspect-ratio crop",                  knobs: [ratio, fit] }
  scroller:  { arranges: "peers on one axis; the last item peeks",       knobs: [item, gap] }
  sticky:    { arranges: "one child, pinned",                             knobs: [top] }
```

Reach for an intrinsic primitive before a threshold. A `grid` whose cells declare a minimum needs none. A `cluster` keeps short pairs (two stats, a label and value) side by side at narrow widths instead of stacking everything.

### Grid patterns

Column counts are never declared. They follow from a cell minimum.

| Pattern | Cell minimum | Gap | Minimum columns |
|---|---|---|---|
| Colour swatches | `gallery-swatch` | `s-3` | 2 |
| Card gallery | `gallery-card` | `s-6` | 1 |
| Component demos | `gallery-demo` | `s-6` | 1 |
| Footer columns | `gallery-footer` | `s-6` | 2 |

```css
.l-grid {
  --cap: calc((100% - (var(--min-columns, 1) - 1) * var(--gap)) / var(--min-columns, 1));
  display: grid; gap: var(--gap);
  grid-template-columns: repeat(auto-fit, minmax(min(var(--min), var(--cap)), 1fr));
}
```

`--min-columns: 2` caps each cell at half the row, so footers and swatches keep two columns at every width. When a gallery would end with one stranded card, the product chooses a cell minimum that avoids it.

### Overflow, wrapping and truncation

There is no sideways page scroll. `html, body { overflow-x: clip }` is a safety net, not a strategy. Every wide child owns its scroll container, which takes `tabindex="0"`, an `aria-label` and a thin, always-visible scrollbar. Rows of peers are sized so the last visible item is cut part-way, which shows there is more. No fade, inset shadow or edge bar marks the overflow.

**Nothing in the chrome wraps.** Buttons, badges, pills, tabs, segmented items, navigation links and labels set `white-space: nowrap`. When they do not fit, the layout changes representation (overflow menu, "Filters" button, select).

| Content | Treatment |
|---|---|
| Labels in rows and controls | One line, `text-overflow: ellipsis`, `min-width: 0` on the flex child |
| Menu descriptors, pager titles, rail titles, breadcrumbs, footer links | One line, ellipsis. Never wrap into uneven stacks |
| Card summaries | Clamp to 2 lines, 3 at most |
| Identifiers (paths, IDs, hashes) | First 8 and last 6 characters around `…` |
| Action labels, navigation labels, numbers, page headings | Never truncated |
| Table cells, code, token names | Never truncated; the scroll container carries them |

A truncated string keeps its full value as its accessible name and shows it in a tooltip on hover and focus. When a task needs the value, the row also offers copy or expansion.

### Density and hit areas

`data-density` on a subtree multiplies spacing and control heights, never type and never hit areas. Results snap to the 4 px grid.

```yaml-extension
density:
  compact:     0.875   # data grids, inspectors, long reference tables
  comfortable: 1       # default
  spacious:    1.125   # reading-first pages, low-vision presets
environment:
  safe-area: add            # added to page margins and to the bottom circles' offset
  hinge: "{spacing.s-7}"    # gutter reserved across a reported fold; no target or critical text crosses it
```

**Every interactive element has a hit area of at least `target` (44 px), whatever its visible size, density or input device.**

- Smaller controls (`button-sm`, `button-icon-sm`, `pill`, `tab`, `segmented-item`) extend their hit area with a centred `::before`, only on the axis where they are smaller than `target`.
- Neighbours keep at least `target` minus their visible size between them (8 px for 36 px controls), so hit areas never overlap.
- Checkboxes and radios always sit in a `row-h` row with their label, which is the hit area.
- Rows that stack with no gap (menu items, select options, sidebar and sheet items) are `row-h` (44 px) tall.

## Elevation & Depth

Depth is drawn with rules first and shadow last. Components name a tier; they never write a shadow.

| Tier | Used by |
|---|---|
| `flat` | Everything on the page, including cards on hover |
| `raised` | An item being dragged |
| `float` | Navigation islands, the capsule, the back circle and the bottom circles at rest |
| `popover` | Menus, select menus, tooltips, toasts, skip link, islands once the page scrolls |
| `modal` | Dialogs, sheets, drawers |

```yaml-extension
elevation:
  light:
    flat:    "none"
    raised:  "0 1px 2px oklch(0.18 0 0 / 0.04), 0 2px 8px oklch(0.18 0 0 / 0.04)"
    float:   "0 2px 6px oklch(0.18 0 0 / 0.05), 0 12px 28px oklch(0.18 0 0 / 0.07)"
    popover: "0 4px 10px oklch(0.18 0 0 / 0.06), 0 18px 42px oklch(0.18 0 0 / 0.10)"
    modal:   "0 8px 20px oklch(0.18 0 0 / 0.08), 0 36px 72px oklch(0.18 0 0 / 0.16)"
  dark:
    flat:    "none"
    raised:  "0 1px 2px oklch(0 0 0 / 0.30)"
    float:   "0 4px 14px oklch(0 0 0 / 0.44)"
    popover: "0 8px 24px oklch(0 0 0 / 0.52)"
    modal:   "0 24px 64px oklch(0 0 0 / 0.64)"
z-index:
  inline: 1
  sticky-rails: 10
  docked-chrome: 20
  navigation: 30
  popover: 40
  drawer-sheet: 50
  modal: 60
  skip-link-toast: 70
```

- **No shadow on hover.** A card responds with an `outline-strong` border.
- **Shadows are centred.** Every shadow has a zero horizontal offset. An inset or sideways shadow is a side stripe by another name.
- **Elevation and border add up.** Every floating surface also carries a 1 px `outline`, so it stays legible when the shadow is not.
- **`z-index` comes from the ladder,** never ad hoc.

## Shapes

Radius is trimodal, and each mode means one thing. In a palette with one inversion, shape is how "is this clickable?" gets answered.

| Shape | Meaning | Components |
|---|---|---|
| `full` | *Press me* | Buttons, filter pills, tabs, segmented controls, navigation islands and capsule; circles (icon buttons, back, bottom circles, radios), plus avatars and dots |
| `xs` / `sm` / `md` | *Type in me, or read me* | Inputs, selects, OTP cells, badges, callouts, code, tables, menus, toasts |
| `lg` | *I contain other things* | Cards, dialogs, sheets, drawers, the prompt field |

| Token | Value | Applied to |
|---|---|---|
| `none` | 0 | Rules, dividers, table cells, full-bleed media, a sheet's open edge |
| `xs` | 6 px | Inline code, checkbox, `kbd`, badge, tooltip, marker |
| `sm` | 10 px | Menu items, sidebar and sheet items, OTP cells, skeletons |
| `md` | 16 px | Inputs, callouts, code blocks, tables, menus, toasts |
| `lg` | 24 px | Cards, dialogs, sheets, drawers |
| `xl` | 32 px | Artwork panels |
| `full` | 9999 px | Capsules and circles |

**Circles are true circles.** Every icon-only control is square before it is rounded (`size`, never separate width and height that can drift), so it is never an oval. The icon sits at the optical centre.

Text entry is rectangular, not a capsule. When every control is a capsule, the capsule stops meaning "press"; a rectangular field also gives long values room.

## Motion

Motion explains state changes. It never entertains. Every transition is interruptible: CSS transitions reverse from their current value, and scripted animations use the Web Animations API.

```yaml-extension
motion:
  ease:             "cubic-bezier(0.22, 1, 0.36, 1)"
  ease-out:         "cubic-bezier(0.16, 1, 0.3, 1)"
  ease-in-out:      "cubic-bezier(0.65, 0, 0.35, 1)"
  ease-spring:      "cubic-bezier(0.34, 1.4, 0.64, 1)"
  duration-instant: 90ms
  duration-fast:    180ms
  duration-normal:  260ms
  duration-slow:    360ms
  stagger-step:     60ms
  stagger-max:      4
  loading-delay:    300ms
  tooltip-delay:    400ms
  typeahead-window: 500ms
  otp-submit-delay: 150ms
  copy-confirm:     1600ms
  toast-duration:   6000ms
  shimmer-stop:     10000ms
  scroll-shadow-at: 8px
```

| Token | Use |
|---|---|
| `duration-instant` | Press feedback (`scale(0.97)`; circles `0.95`), checkbox tick |
| `duration-fast` | Hover, focus, colour, small toggles, segmented thumb |
| `duration-normal` | Theme change, accordion, menu open, exits |
| `duration-slow` | Sheets, drawers and region slides; dialog entrance; first-paint reveal |
| `ease-spring` | One place only: the OTP cell fill |

- **Entrance:** opacity and a 12 px rise over `duration-slow`, staggered over at most four items, first paint only.
- **Scroll reveal:** an `IntersectionObserver` adds `.in` once. Content is visible without JavaScript.
- **Animate only** `transform`, `opacity`, `background-color`, `border-color`, `color`, `box-shadow`. The accordion animates `grid-template-rows: 0fr → 1fr`, never `height`.
- No parallax, bounce, scroll-jacking or auto-advancing carousels.

Under `prefers-reduced-motion: reduce`, every animation and transition completes in 1 ms, smooth scrolling becomes a jump, the reveal observer is skipped, and shimmer becomes a still fill. The still state is always the finished state.

## Iconography

**Vocabulary: Phosphor. Delivery: an inline SVG sprite.** Neue keeps Phosphor's names, 24 px grid and regular/fill split, and ships a sprite because a failed webfont leaves icon-only controls blank, and some screen readers announce ligature fonts as words. Brand marks use Simple Icons with `alt=""`.

- **Grid:** 24 × 24, 1.5 px stroke, round caps and joins, `currentColor`.
- **Size** comes from the control: `icon-xs` small buttons and badges, `icon-sm` rows and callouts, `icon-md` buttons and fields, `icon-lg` navigation, `icon-xl` standalone, `icon-2xl` empty states.
- **Stroke everywhere; fill only for state.** Filled means "this is on".
- **Chevrons rotate** rather than swap. In right-to-left layouts, directional glyphs mirror.
- **Every icon means something.** Decorative icons do not exist here.

**Icon-only controls** are true circles with:

- an `aria-label`, the same words a labelled version would show;
- a tooltip on hover after `tooltip-delay` and on focus at once, dismissible with Escape;
- the full hit area, with the glyph centred;
- a hover wash and the focus ring, so they read as interactive.

They are used only for universal actions (close, search, menu, back, copy, more, top) or for actions so frequent a label would be noise. Rare and destructive actions keep a text label.

## Artwork

Artwork is the one place Neue is expressive. It is artwork, not diagrams used as decoration, and it never styles the interface.

- **Flat geometric compositions:** discs, quarter-circles, bars, pills and grids, composed with deliberate negative space.
- **Every shape means something about the subject.** A chapter tile's glyph describes its chapter; a feature illustration shows the relationship the feature creates. If a shape cannot be explained, it is removed.
- **Its own palette, on its own paper.** Artwork uses the palette below, printed on `paper` in both themes, so it reads the same in light and dark.
- **Labels are checked.** Small labels inside artwork use whichever of `ink` or `paper` the table gives for their background, at 4.5:1 or better, and are hidden by a container query when the artwork renders narrower than `art-label-min`.
- **Vary the composition.** A set of artwork (chapter tiles, feature illustrations, empty states) shares the palette and shape vocabulary but never repeats one composition.
- **Never:** blobs, gradient meshes, stock-vector people, glossy 3D icons, particle fields, or the artwork's shapes and colours applied to buttons, cards or navigation.

```yaml-extension
artwork:
  paper:         "oklch(0.975 0.008 250)"
  paper-soft:    "oklch(0.94 0.012 250)"
  ink:           "oklch(0.24 0.03 265)"
  ink-soft:      "oklch(0.42 0.03 265)"
  cobalt:        "oklch(0.50 0.19 262)"
  cobalt-soft:   "oklch(0.88 0.05 262)"
  sky:           "oklch(0.76 0.11 230)"
  sky-soft:      "oklch(0.93 0.035 230)"
  flamingo:      "oklch(0.70 0.15 12)"
  flamingo-soft: "oklch(0.92 0.04 12)"
  sun:           "oklch(0.85 0.15 88)"
  sun-soft:      "oklch(0.95 0.05 90)"
  mint:          "oklch(0.82 0.11 165)"
  mint-soft:     "oklch(0.94 0.035 165)"
  lilac:         "oklch(0.73 0.11 300)"
  lilac-soft:    "oklch(0.93 0.03 300)"
labels:
  # label colour per artwork colour; the checker verifies 4.5:1
  paper: ink
  paper-soft: ink
  ink: paper
  ink-soft: paper
  cobalt: paper
  cobalt-soft: ink
  sky: ink
  sky-soft: ink
  flamingo: ink
  flamingo-soft: ink
  sun: ink
  sun-soft: ink
  mint: ink
  mint-soft: ink
  lilac: ink
  lilac-soft: ink
```

## Components

Each component is specified as anatomy, variants, states, keyboard and notes. Colours, type, size and padding are in the frontmatter. Borders, gaps and elevation tiers are in the block below, keyed by the same names. States shared by every control (hover, press, focus, disabled) are defined once in Interaction.

```yaml-extension
component-extensions:
  # borderColor · borderWidth (default hairline) · gap · shadow (an elevation tier)
  # A key may name a state of a frontmatter component (card-hover, input-invalid).
  marker:                  { borderColor: "{colors.outline}" }
  button:                  { borderColor: transparent, gap: "{spacing.s-2}", shadow: flat }
  button-secondary:        { borderColor: "{colors.outline-strong}" }
  button-secondary-hover:  { borderColor: "{colors.on-surface}" }
  button-icon:             { borderColor: "{colors.outline-strong}" }
  back:                    { borderColor: "{colors.outline}", shadow: float }
  fab:                     { borderColor: "{colors.outline}", shadow: float }
  fab-primary:             { borderColor: "{colors.primary}" }
  nav-island:              { borderColor: "{colors.outline}", gap: "{spacing.s-1}", shadow: float }
  nav-island-scrolled:     { shadow: popover }
  nav-capsule:             { borderColor: "{colors.outline}", gap: 0px, shadow: float }
  nav-icon:                { borderColor: transparent }
  nav-sheet-item:          { gap: "{spacing.s-3}" }
  pager:                   { borderColor: "{colors.outline}", gap: "{spacing.s-1}" }
  pager-hover:             { borderColor: "{colors.outline-strong}" }
  breadcrumb:              { gap: "{spacing.s-2}" }
  save-state:              { gap: "{spacing.s-1}" }
  drawer:                  { borderColor: "{colors.outline}", shadow: modal }
  skip-link:               { shadow: popover }
  tablist:                 { borderColor: transparent, gap: "{spacing.s-2}" }
  input:                   { borderColor: "{colors.outline-strong}" }
  input-hover:             { borderColor: "{colors.on-surface-3}" }
  input-invalid:           { borderColor: "{colors.error}" }
  input-group:             { borderColor: "{colors.outline-strong}", gap: "{spacing.s-1}" }
  prompt:                  { borderColor: "{colors.outline-strong}", gap: "{spacing.s-2}", shadow: flat }
  field-error:             { gap: "{spacing.s-2}" }
  checkbox:                { borderColor: "{colors.outline-strong}" }
  checkbox-checked:        { borderColor: "{colors.primary}" }
  radio:                   { borderColor: "{colors.outline-strong}" }
  radio-checked:           { borderColor: "{colors.primary}" }
  toggle-track:            { borderColor: "{colors.outline-strong}" }
  toggle-track-checked:    { borderColor: "{colors.primary}" }
  toggle-thumb:            { borderColor: "{colors.outline-strong}" }
  select-trigger:          { borderColor: "{colors.outline-strong}", gap: "{spacing.s-3}" }
  select-menu:             { borderColor: "{colors.outline}", shadow: popover }
  select-option:           { gap: "{spacing.s-3}" }
  segmented:               { borderColor: "{colors.outline-strong}", gap: 2px }
  segmented-item-selected: { borderColor: "{colors.outline-strong}" }
  otp-cell:                { borderColor: "{colors.outline-strong}" }
  otp-cell-filled:         { borderColor: "{colors.on-surface-2}" }
  otp-cell-invalid:        { borderColor: "{colors.error}" }
  modal:                   { borderColor: "{colors.outline}", gap: "{spacing.s-5}", shadow: modal }
  sheet:                   { borderColor: "{colors.outline}", shadow: modal }
  menu:                    { borderColor: "{colors.outline}", shadow: popover }
  menu-item:               { gap: "{spacing.s-3}" }
  tooltip:                 { shadow: popover }
  toast:                   { borderColor: "{colors.outline}", gap: "{spacing.s-3}", shadow: popover }
  accordion-item:          { borderColor: "{colors.outline}" }
  accordion-trigger:       { gap: "{spacing.s-4}" }
  card:                    { borderColor: "{colors.outline}", shadow: flat }
  card-hover:              { borderColor: "{colors.outline-strong}", shadow: flat }
  pill:                    { borderColor: "{colors.outline-strong}", gap: "{spacing.s-2}" }
  pill-selected:           { borderColor: "{colors.outline-strong}" }
  badge:                   { borderColor: transparent, gap: "{spacing.s-1}" }
  kbd:                     { borderColor: transparent }
  callout:                 { borderColor: "{colors.outline}", gap: "{spacing.s-3}" }
  callout-progress:        { borderColor: transparent }
  callout-error:           { borderColor: transparent }
  callout-success:         { borderColor: transparent }
  callout-warning:         { borderColor: transparent }
  callout-info:            { borderColor: transparent }
  table:                   { borderColor: "{colors.outline}" }
  table-cell:              { borderColor: "{colors.outline-soft}" }
  avatar:                  { borderColor: "{colors.outline}" }
  code-inline:             { borderColor: transparent }
  code-block:              { borderColor: transparent }
  code-toolbar:            { borderColor: transparent }
  scroll-region:           { borderColor: "{colors.outline}", gap: "{spacing.s-4}" }
  spinner:                 { borderColor: currentColor, borderWidth: "{spacing.rule-thick}" }
  empty-state:             { gap: "{spacing.s-3}" }
```

### Button

Anatomy: `[icon] Label`, centred, in a `full` capsule at `control-h`.

**Labels are one word and never wrap**: Save, Create, Open, Publish, Delete, Copy, Read, Login, Logout. The object comes from context; the fuller meaning goes in `aria-label`, which begins with the visible word ("Publish" → "Publish Q3 report").

Variants:

- `primary`: the inversion, once per view.
- `secondary`: `surface` with `outline-strong`.
- `ghost`: no chrome; tertiary actions and "Cancel".
- `danger`: inside a destructive confirmation only, where it is the primary action.
- `icon`: a true circle with `aria-label` and tooltip.
- Sizes: `sm`, default, `lg`.

States: hover changes colour only; active scales to 0.97; focus shows the ring; disabled uses `surface-3` / `on-surface-3` (`aria-disabled` when it must stay focusable to explain itself); loading swaps the icon for a spinner, keeps the label and width, and sets `aria-busy`.

`Enter` and `Space` activate. A button is never removed from the tab order to disable it. State confirms in the button's own word: Publish → Publishing… → Published.

### Back and the bottom circles

- **Back** is a `back` circle (44 px, `float`) at the start of the page header, on any view with a parent. Its `aria-label` and tooltip name the destination ("Back to Components"). It returns to the previous view in the same flow with scroll, filters and selection restored, or to the parent when the page was entered directly.
- **Bottom circles** (`fab`, 56 px, `float`) appear only below `nav-inline-at`. They are described in Navigation.

### Input family

Text field, textarea, select, combobox, search, date, OTP and prompt share one family: the same boundary, radius scale, typeface, padding rhythm, icon size and states. Height is `field-h` except where the content needs more: the growing textarea and prompt, and the OTP cells.

Anatomy: `field-label` → field (value, plus a trailing affordance: chevron, clear or icon) → `field-hint` or `field-error`. The label is always visible above the field. A placeholder is an example, never the label.

States:

| State | Treatment |
|---|---|
| Rest | `outline-strong` border |
| Hover | Border firms to `on-surface-3` |
| Focus | Border becomes `focus-field` with a 3 px `focus-field-halo`. No black ring |
| Filled | Unchanged from rest |
| Invalid | `error` border, `aria-invalid`, and a message with an icon that names the fix, linked by `aria-describedby` |
| Disabled | `surface-3` / `on-surface-3` |
| Read-only | `surface-2`, border unchanged |

- **Textarea:** at least `textarea-min`, `resize: vertical`.
- **Input group:** a field and a button sharing one boundary; focus styles the group via `:focus-within`.
- **Prompt:** one growing field (`lg` radius, `body-md`) for generators and commands. Its key actions sit inside it at the bottom end: attach, options and a primary submit circle. Advanced options open from "Options" in a popover; they never line up as selects above the field.
- At narrow widths every input spans its container and keeps its height and hit area.

### Checkbox, radio, toggle

A 20 px box (`xs`) or circle (`full`) plus a clickable `body-sm` label inside the hit area. The real `<input>` is visually hidden but focusable; the ring draws on the visible box.

States: unchecked, checked (`primary` fill, `on-primary` glyph), indeterminate, disabled, invalid (group level). A toggle is for immediate, self-saving settings; a checkbox is for values submitted with a form. The toggle's track and thumb carry `outline-strong`, so "off" reads at 3:1.

`Space` toggles. In a radio group, arrows move and select, and the group is one tab stop.

### Select

A button-triggered listbox for options with icons, descriptions or groups. Native `<select>` stays right for long plain lists, styled to match the family.

Anatomy: `select-trigger` (value + chevron) → `select-menu` (`popover`, at most `menu-max-h` tall, own scroll) → `select-option` rows at `row-h`.

Roles: trigger `role="combobox"` with `aria-expanded`, `aria-haspopup="listbox"`, `aria-controls`; menu `role="listbox"`; rows `role="option"` with `aria-selected`; active row by `aria-activedescendant`, with DOM focus kept on the trigger.

| Key | Does |
|---|---|
| `Space` `Enter` `↓` `↑` | Open |
| `↓` `↑` · `Home` `End` | Move · jump |
| Typing | Prefix match within `typeahead-window` |
| `Enter` | Select and close |
| `Escape` | Close, restore the previous value |
| `Tab` | Commit and close |

The menu flips above when it would overflow and does not trap focus. Below `overlay-at` it opens as a sheet with the same roles.

### Segmented control

One choice among two to five short options that apply at once (view mode, theme, timeframe). A `surface-2` capsule track bounded by `outline-strong`; the selected item is a `surface` capsule with an `outline-strong` border and no shadow.

`role="radiogroup"` with `role="radio"` items. `Tab` enters at the selected item; arrows move and select. When the container cannot give every item its hit area, it becomes a select.

### Tabs

For switching panels in one region. Tabs are capsules on no baseline. The selected tab takes the `surface-3` wash and `label-md` weight: the same current-state treatment as navigation. There is no underline or marker.

Roles `tablist` / `tab` / `tabpanel`; one tab stop; arrows move and activate; `Home` and `End` jump. An overflowing tablist scrolls, with the last tab peeking, and never wraps.

### OTP field

A label, four to eight `otp-cell` boxes (`s-2` apart, `s-4` at the midpoint for six or more), then a hint or error. One visually hidden `<input inputmode="numeric" autocomplete="one-time-code">` holds the value, so paste, autofill and password managers work.

- Focus: the field-focus treatment on the group; the current cell shows the caret.
- Filled: the border firms to `on-surface-2` with the spring.
- Complete: submits after `otp-submit-delay`. Invalid: all cells take `error`, the value is kept.
- Digits advance; `Backspace` on an empty cell clears the previous one; paste strips non-digits.
- Progress is announced politely ("3 of 6 entered"). Digits are never masked.

### Menu, account menu, preferences

A trigger, then a `menu`: an optional header (avatar, name, email in `body-xs`), groups of `menu-item` rows at `row-h`, and any destructive item last, separated, in `error`. Items are one to three words.

- **Account menu** (products with accounts): profile, settings, a Preferences group (theme as a Light · Dark · Auto segmented control, language, density), then Sign out.
- **Preferences menu** (products without accounts): the same Preferences group alone, behind the preferences icon.

Roles: `<button aria-haspopup="menu" aria-expanded>`; `role="menu"`; `menuitem`, or `menuitemradio` for choices. `Enter`, `Space` or `↓` open on the first item, `↑` on the last; arrows wrap; typing jumps by first letter; Escape closes and returns focus. DOM focus moves into the menu. Below `overlay-at` it opens as a sheet.

### Accordion

A stack of items, each a full-width `<button>` inside a heading at the right level, plus a panel.

- **Bordered:** each item is its own `outline` card, `s-3` apart.
- **Flush:** items separated by hairlines.

States: collapsed, expanded (`aria-expanded="true"`, chevron at 180°), hover (`scrim`), focus, disabled.

Three details matter:

- **Open state lives on the item.** Style `.accordion-item[data-open="true"] > .accordion-panel`; the script sets it with `aria-expanded`.
- **The panel owes its trigger a gap:** `s-4` above, `s-6` below.
- **Find-in-page works:** drop `hidden="until-found"` first, set `data-open` on the next frame; on close, restore it on `transitionend`.

### Dialog, drawer, sheet

The lightest layer wins: inline, then tooltip, popover, menu, drawer or sheet, and a dialog only for a decision that blocks the flow. Information, settings and forms over five fields use a drawer or a page.

All three anchors share one behaviour: `modal` elevation, a focus trap, close on Escape and on a close circle, scroll lock with scrollbar compensation, and focus returned to the trigger.

```
┌──────────────────────────────────────────────────┐
│ Delete "Q3 report"?                          (×) │  headline-xs title naming the decision
│ Its 12 comments are deleted with it.             │  one line of context, body-sm on-surface-2
│                                                  │
│                              [Cancel]  [Delete]  │  ghost secondary · primary (or danger)
└──────────────────────────────────────────────────┘
```

- **Dialog:** centred, built on `<dialog>` with `showModal()`. Sized to its content (`modal-sm` 400, `modal` 560, `modal-lg` 720), up to 85 dvh with an internal scroll. `s-6` padding, `lg` radius, one `outline` border plus elevation. No heavy border, no oversized padding.
- **Drawer:** enters from the end edge for secondary work beside the page.
- **Sheet:** enters from the bottom. Below `overlay-at`, dialogs, drawers and menus become sheets, with their actions pinned to the bottom.
- A dialog never opens another dialog; a follow-up step replaces its content.

### Pill, badge, dot, kbd

- **Pill:** a filter chip: a button with `outline-strong` and the full hit area. Selected, it takes the `surface-3` wash, weight 500 and a leading check. Static labels are badges, not pills.
- **Badge:** a short, non-interactive label (`label-sm`, 24 px, `xs` radius). The neutral `badge` carries metadata such as a version. A `badge-<family>` carries a category in its family's ink and tint. Badges never wrap.
- **Dot:** 7 px, always beside a text label, in a category ink or a status colour.
- **`kbd`:** a key or chord in `mono-xs` on `surface-2`.

### Callout

`[icon] [title, label-lg] [body, body-xs]` in an `md` container, capped at `measure-narrow`. Each callout draws its edge one way: status and progress callouts are tinted wells with no border; neutral callouts are a hairline outline on the page field.

| Tone | Background | Border | Icon |
|---|---|---|---|
| error, success, warning, info | Status `*-surface` | None | Status glyph |
| progress | `surface-2` | None | Spinner |
| neutral | `background` | `outline` | Optional |

A callout reporting the result of an action is `role="status"`, or `role="alert"` for errors. Editorial callouts take no role. No callout has a side stripe.

### Card

An `lg` hairline outline on the page field, flat at rest, with no fill of its own. On hover the border firms to `outline-strong`; it never gains a shadow. Media sits above an `s-5` body at 16/10.

A card presents one record at a declared disclosure level, with one target. When the whole card is a link, the anchor wraps the title and stretches over the card with a pseudo-element. Titles are `headline-sm`, summaries clamp to two lines, and internals respond to a `card` container query. A card never contains another card.

### Table

A table sits in a scroll region with an `md` radius and an `outline` border on the page field; the table has a `min-width`.

- Header: `caption-md` uppercase on `surface-2`. Cells: `body-xs`, `s-4` padding, `outline-soft` rules, none under the last row.
- Numeric columns are right-aligned and tabular. Cells never truncate.
- Column order: identifier, most-compared, actions.
- Sortable headers are buttons with `aria-sort`. Sort and filter live in the URL.
- Row actions sit in a keyboard-reachable trailing menu, never hover-only. Bulk actions appear only after an explicit "Select" toggle.
- Below `overlay-at`, a table of more than four columns may stack as `label: value` rows; the DOM stays a `<table>`.

### Code block

A recessed `code-surface` well with no border: a `code-toolbar` (language badge, filename, wrap toggle, copy) separated from the code by a `divider`, then `pre[tabindex="0"]` with an `aria-label`, then `code`.

- Tokens are wrapped in `<span class="tok-*">`, one class per `syntax-*` component, so every syntax colour is contrast-checked. Unknown languages render as `code-plain`.
- Line numbers opt in with `data-line-numbers`.
- `data-highlight="3,7-9"` adds the `code-line-highlight` wash across the whole line. There is no edge marker.
- Diff lines add a `+` or `−` glyph as well as colour.
- Wrapping is off by default. Copy swaps to a check for `copy-confirm` and announces "Copied".

### Avatar

`full` radius with a 1 px `outline`. The fallback is initials on `surface-3`, never a silhouette. When a person belongs to a category, the ring takes that family's ink. Stacks overlap by 30 % with a 2 px `surface` ring; a `+N` badge follows the fourth.

### Pager

Previous and next pages are links, not buttons:

```
┌────────────────────────────┐   ┌────────────────────────────┐
│ PREVIOUS                   │   │                       NEXT │
│ Typography                 │   │ Elevation and depth that … │
└────────────────────────────┘   └────────────────────────────┘
```

Each is a `pager` block: a `caption-md` label and a one-line title that truncates. The whole block is the link; hover firms the border. Below 600 px the two blocks stay side by side when both titles fit their minimum, and stack otherwise.

### Charts

A chart is a picture of a table, and the table is always in the DOM. Every chart is a `figure`:

1. A `figcaption` whose first line states the finding ("Weekly readers rose 18 % after the redesign").
2. The plot.
3. The table: visible beneath the plot when readers must cite values, behind a "Data" disclosure otherwise.

ApexCharts, bundled, is themed by an adapter that reads the computed `chart-*` and `series-*` tokens. When a series is a category, it takes that category's family ink. Legend keys carry a shape as well as a colour, lines beyond four carry dashes, and deltas carry an arrow and a sign. The legend is `<button aria-pressed>` entries; the plot is `role="img"` labelled by the caption.

| Condition | Behaviour |
|---|---|
| Reduced motion | No entrance animation |
| `forced-colors` | Plot hidden, table shown |
| Below `overlay-at` with `data-collapse="table"` | Table instead of plot |
| Library absent | Table |

### Canvas tools

The `canvas` shell keeps the artefact first:

- One floating tool island (`nav-island` treatment) at the bottom centre holds the seven or fewer most-used tools as true circles, with tooltips that show shortcuts.
- Tools for the current selection appear in a small island beside the selection, and disappear with it.
- Advanced tools open from "More" in a popover, or in the panel and inspector regions.
- Below `nav-inline-at`, the tool island becomes the centre component between the bottom circles (see Navigation).

## Navigation

The navigation answers *what is this product* and *where am I*. It is one compact row in the frame at wide widths, and a quiet top bar plus two bottom circles at narrow widths. It never becomes a second content area.

### Wide: one row, three islands

```
| ( ◉ Neue )             ( Overview  Foundations  Components  Patterns  Guides )             ( ⌕ ◐ ) |
  ^ frame start edge                     centred in the frame                    frame end edge ^
```

The row is sticky at `nav-top`, laid out as a `1fr auto 1fr` grid inside the frame:

- **Brand island:** mark plus name (`label-lg`), outer edge on the frame's start edge, routing home.
- **Links island:** the top-level destinations in `nav-md`, centred in the frame however wide the outer islands are. Links are high-level destinations that land on a hub page; the hub lists what is inside. Links have no carets. A dropdown is added only for a genuinely short group, and only on request.
- **Utility capsule:** bare 44 px icon circles in one pill, outer edge on the frame's end edge. It holds search and one grouped menu (the account menu, or the preferences menu when there are no accounts). There are no bordered circles inside the capsule.

All three are 56 px tall, `full` radius, with an `outline` border, `float` elevation and a translucent `surface` with backdrop blur. The row sets `pointer-events: none` and each island turns it back on, so the gaps between islands are real: content scrolls visibly between them and they never block clicks. Past `scroll-shadow-at` the shadow deepens to `popover`; nothing else moves or resizes.

**Current item:** the `surface-3` wash plus `label-md` weight. There is no underline, dot or marker under the pill. Current is matched by route pattern (`/components/**`), and the link carries `aria-current="page"`.

### Narrow: top bar and two circles

Below `nav-inline-at`, measured on the frame:

```
TOP      ( ◉ )                                                ( ⌕ ◐ )
         brand mark only                                      utility capsule

BOTTOM   ( ≡ )                                                  ( ↑ )
         menu                                                   action
```

- **Brand island:** the mark alone in a 56 px circle, with the product name as its accessible name. It is the same mark asset as at wide widths.
- **Utility capsule:** search and preferences (or the account menu) stay together at the top end, unchanged. Search is never moved to the bottom.
- **Menu circle:** a `fab` at the bottom start, above the safe area, `s-4` plus the gutter from the edge. It opens the menu sheet.
- **Action circle:** a `fab` at the bottom end, mirroring the menu circle, always present. It holds the page's primary action as `fab-primary`, which is then not repeated in the page header. Without one, reading pages with four or more sections show "Contents" (opening "On this page" as a sheet), and every other page shows "Top", which is `aria-disabled` and dimmed until the reader has scrolled.
- **Centre:** empty. A specialised component appears between the circles only in rare cases: a playing media control, canvas tools, or wizard progress. It is one line, 56 px tall, and never the only path to anything.
- There is never a single floating pill of links.

Content reserves `fab` + `s-4` + safe area at the bottom, so nothing hides behind the circles. The circles step aside while the on-screen keyboard is open.

### Menu sheet

```
◉ Neue                                                        (×)
───────────────────────────────────────────────────────────────
[▤] Overview      Product principles at a glance
[▣] Foundations   Colour, type, space and shape …            ← current: wash + weight
[▦] Components    Every control and its states
    Docs tree (reading shell only), as a flush accordion
───────────────────────────────────────────────────────────────
ACCOUNT  [●] Ana Silva · Settings · Logout
```

A compact sheet: every destination in the same order, with its icon, label and descriptor on **one line**, the descriptor truncating, then one account row. Nothing else: no legal line, no version, no promotion. The current item takes the wash and weight and is visible when the sheet opens. In the reading shell, the docs tree follows as a flush accordion, opened at the current page. The sheet traps focus and closes on Escape, the system back gesture or the close circle, returning focus to the menu circle.

### Page context

On working and detail views the page header carries the context; there is no second navigation row.

- **Back:** the floating `back` circle at the start of the page header (see Components).
- **Title:** the page heading, at most two balanced lines. In the `canvas` shell, the links island shows the artefact's name instead of links, truncating, renameable in place, with its full name in a tooltip. Home and back stay one step away.
- **Save state:** a `save-state` beside the title: an icon plus one word (Saved · Saving · Unsaved · Offline · Failed) in `body-xs` `on-surface-3`, announced politely. Only Failed becomes prominent (`error` colour, a "Retry" ghost button). Autosaves never raise a toast.
- **Breadcrumbs:** only three levels deep or more, one line, with middle levels collapsed into a "…" menu.

### In-page navigation

- **Docs tree** (`panel`, from `rails-at`): grouped links with `mono-xs` group labels; `<nav aria-label="Docs">`; current link by wash and weight; its own scroll, remembered across page loads; titles truncate.
- **On this page** (`inspector`, from `rails-at`): the h2 and h3 anchors, with markers where sections are numbered; scrollspy by `IntersectionObserver` with `rootMargin: "-{scroll-offset} 0px -70% 0px"`; current entry by weight and `on-surface`.
- **Below `rails-at`:** "On this page" is a disclosure at the top of the reading column, and the docs tree lives in the menu sheet.
- **Pagers** close every reading page (see Components).
- The skip link is the first focusable element, visible on focus, jumping to `#main` (`tabindex="-1"`). In-page anchors scroll smoothly (instantly under reduced motion) and move focus to the target.

### Footer

The footer is a compact conclusion in the frame:

```
| One sentence that closes the page.                                         (↑) |
| Foundations     Components      Patterns      Resources                        |
| Colour          Button          Forms         Changelog                        |
| ◉ © 2026 Neue   [v2.0.0]   [● Stable]                     Licence · Privacy   |
```

1. **Closing line:** one sentence and a "Top" circle. Optional.
2. **Link columns:** the taxonomy's groups, using the `grid` primitive with `--min: var(--spacing-gallery-footer); --min-columns: 2`, so there are always at least two columns. Links truncate to one line. A list that exists elsewhere is not repeated. Products with no destinations beyond the top level omit this band.
3. **Meta line:** the mark, © year and name, version and status as `badge`s, then the legal links.

Footer spacing is the band step. There are no paragraphs and no newsletter block.

## Interaction

### Focus

```css
:where(a, button, select, summary, [tabindex]):focus { outline: none; }
:where(a, button, summary, [tabindex]):focus-visible {
  outline: var(--spacing-rule-thick) solid var(--color-focus); outline-offset: 2px;
}
:is(input, textarea, select, .input-group, .otp-group, .prompt):focus-within {
  outline: none; border-color: var(--color-focus-field);
  box-shadow: 0 0 0 var(--spacing-halo) var(--color-focus-field-halo);
}
@media (forced-colors: active) {
  :focus-visible,
  :is(input, textarea, select):focus,
  :is(.input-group, .otp-group, .prompt):focus-within { outline: 2px solid Highlight; box-shadow: none; }
}
```

- **Buttons, links and composite widgets** show a 2 px `focus` ring at a 2 px offset, on `:focus-visible` only. It clears 17:1 in both themes.
- **Text fields** show the `focus-field` border and halo (`field-focus-border`, `field-focus-halo`): a hue against neutral surfaces, 5.67:1 light and 7.55:1 dark.
- Composite controls draw the indicator on the visible element. Every field reserves 3 px of bleed so a halo is never clipped. Focusable elements set `scroll-margin-top` so nothing hides under the chrome.

### Hover, press, disabled

- **Hover** is a `scrim` wash or a firmer border over `duration-fast`, suppressed under `@media (hover: none)`.
- **Press** is a scale over `duration-instant`.
- **Disabled** controls drop to `surface-3` / `on-surface-3`; `aria-disabled` keeps them focusable when they must explain why.

### Controllers bind once

Every controller binds inside one `boot()` guarded by a flag on the root. A double-bound toggle fires twice and cancels itself.

### Feedback

A change confirms in the control's own word: Publish → Published. Destructive confirmations are dialogs whose button repeats the verb ("Delete"). Where undo is possible, it replaces the confirmation.

**Toasts** are one-line `md` panels at the bottom centre, above the circles, at most three. Each has a close button and at most one one-word action, dismisses after `toast-duration` (pausing on hover and focus), announces politely, and never holds the only path to anything.

## Forms

- **Structure:** a `fieldset` per group with a `mono-xs` uppercase legend, fields in one column, then actions. Paired fields (city and postcode) share a row only in a container at least `pair-at` wide.
- **Labels and help:** every field has a visible `<label for>`. Hints sit below, linked by `aria-describedby`, and state the constraint first ("At least 12 characters"). The form marks whichever of required or optional is the minority, and says so once.
- **Validation:** on submit, and on blur for filled fields only; never per keystroke. Errors name the fix ("Enter a date in the future"). A failed submit moves focus to the first invalid field and shows a `role="alert"` callout above the actions linking to each failure. Success is a `role="status"` callout. A form never silently resets, and input survives errors, resizing and navigation.
- **WCAG 2.2:** earlier answers are offered again (3.3.7); paste and autofill work everywhere, with no puzzles (3.3.8); nothing requires a drag (2.5.7); help sits in the same place on every page (3.2.6). Every field with an autocomplete token sets it.

## States

### Loading

Nothing shows a loading state before `loading-delay` (300 ms).

| Mechanism | When | Behaviour |
|---|---|---|
| Skeleton | Layout known | `surface-3` blocks with the real content's boxes; shimmer stops after `shimmer-stop` |
| Spinner | A control is working | Replaces the icon; label and width kept; `aria-busy` |
| Progress bar | Known total | `progress-track` + `progress-fill`, `aria-valuenow` |
| Progress callout | A background task | `callout-progress` with a sentence ("Syncing 12 files…") |

The region being replaced is `aria-busy="true"`; the result is announced once. A media skeleton declares the media's `aspect-ratio` with `flex: 0 0 auto` and is never capped with `max-height`.

### Empty

An empty region is an instruction: an `icon-2xl` (or a small artwork), a `headline-xs` title in the user's words, one `body-sm` sentence, and one primary action that does exactly that. It centres as one unit, at `measure-narrow`, inside the region it replaces.

- **First run:** all four parts.
- **No results:** the title names the query; the action is "Clear".
- **Cleared by the user:** one quiet line.

### Error

| Scope | Presentation | Recovery |
|---|---|---|
| Field | `error` border and message | Inline; value kept |
| Form | `role="alert"` callout above the actions | Fix and resubmit |
| Region | Icon, one-line cause, "Retry" | That region only |
| Page | The empty-state layout at `headline-md` | "Reload", plus a route back |

Errors say what happened and what to do. They never say "Oops", never apologise, never use exclamation marks, and always keep the user's work. Technical detail sits behind a "Details" disclosure in `mono-md`. Offline is a `warning` callout below the navigation that clears itself. 404 and 500 pages keep the full navigation and search.

## Accessibility

**Target: WCAG 2.2 AA, in both themes, at every container width.** Where Neue goes further, the stricter value is the requirement.

- **Contrast:** text ≥ 4.5:1; control boundaries, state indicators, field focus and series ≥ 3:1; checked on every build in both themes. No meaning is carried by hue alone.
- **Keyboard:** everything reachable in DOM order with a visible indicator; no positive `tabindex`; focus trapped only in dialogs, drawers and sheets and restored on close; Escape closes the topmost layer only; composite widgets follow the WAI-ARIA Authoring Practices.
- **Structure:** one h1 per page, no skipped levels, labelled landmarks from the region roles, `lang` set, unique titles leading with the page name.
- **Targets and motion:** every hit area ≥ 44 px; reduced motion honoured with finished still states; nothing auto-plays, auto-advances, flashes or times out.
- **Adaptation keeps semantics:** a region that moves to an overlay or sheet keeps its name, role and order.
- **Zoom:** usable at 200 %; one column with no sideways scroll at 400 %.

**Testing floor before a component is done:** a keyboard-only pass; VoiceOver with Safari and NVDA with Firefox; 200 % and 400 % zoom; both themes, reduced motion and forced colours; every test width; axe-core with zero violations.

**Browser checks.** Every Neue project adds these to its browser tests and runs them at every test width, in both themes:

| Check | Pass when |
|---|---|
| Frame | The brand island's outer edge equals the content's start edge; the capsule's outer edge equals the content's end edge; the footer shares both (±1 px) |
| Reading column | Its start edge equals the frame's start edge |
| Wrapping | No button, badge, pill, tab, navigation link, descriptor, pager title, breadcrumb or footer link is taller than one line |
| Labels | Every top-level button label is one word |
| Circles | Every icon-only control has equal computed width and height |
| Side stripes | No element has a border on exactly one inline edge, or a box-shadow with a horizontal offset |
| Section sign | The rendered text contains no section sign |
| Narrow navigation | Below `nav-inline-at`: the brand shows the mark only, the capsule is at the top end, and both bottom circles are present |
| Hit areas | Every interactive element's hit area is at least 44 × 44 px |

## Do's and Don'ts

| Do | Don't |
|---|---|
| Resolve every value to a token | Write `#424242`, `rgba(0,0,0,.5)` or `13px` in a component |
| Align navigation, content and footer to one frame | Give a page its own narrower, centred container |
| Start a reading column at the frame's start edge | Centre a narrow column in a wide frame |
| Keep the wide row to three islands of equal height | Add a fourth island or a second row |
| Mark the current item with a wash and weight 500 | Put an underline, dot or side bar under or beside it |
| Put bare icon circles in one utility capsule | Put bordered circles inside a pill, or scatter loose icons |
| Send top links to hub pages | Add a caret dropdown to every link |
| Use a menu circle and an action circle at narrow | Use a single floating pill of links |
| Keep search and preferences at the top | Bury search in a bottom dock |
| Write one-word button labels; put the rest in `aria-label` | Write "Create new workspace" or "Sign in", or let a label wrap |
| Truncate descriptors, pager titles and footer links to one line | Let them wrap into uneven stacks |
| Number sections in a light-bordered marker | Print the section sign, or put numbers in filled badges |
| Use one narrow band step everywhere | Set narrow paddings per page |
| Colour categories with their family, every time | Add rainbow strips or colour for variety |
| Give text fields the hue border and halo on focus | Draw a black ring around a text field |
| Group with space, type and full outlines; draw each container's edge one way | Add a side stripe, inset side shadow, edge fade or vertical bar; give a card both a fill and a border |
| Keep one level of containment | Put a card inside a card |
| Firm a card's border on hover | Lift a flat card with a shadow |
| Make artwork mean something about its subject | Use blobs, gradients or stock vectors; style controls like artwork |
| Use the lightest layer; size dialogs to content | Open a dialog for information, or a dialog from a dialog |
| Release a region down the ladder | Hide a region because space ran out |
| Write errors that name the fix | Write "Oops! Something went wrong." |

## Changes in 2.0

Neue 2.0.0 replaces 1.2.0 and the 2.0.0 draft of 2026-10-03. Visible changes are marked ●.

| Change | Why |
|---|---|
| ● One frame (`workspace-max`, 1280 px) for navigation, content and footer, with aligned edges; reading columns start at the frame's start edge | Navigation, content and footer drifted apart; centred narrow columns broke the edges |
| ● Wide navigation: three equal islands; links land on hubs with no carets; current item is wash + weight, no marker; utilities are bare icons in one capsule | Navigation was crowded and inconsistent |
| ● Narrow navigation: mark-only brand and utility capsule at the top; menu circle and action circle at the bottom; centre empty except in rare cases | The icon dock and single pill kept returning as defects |
| ● Back circle, one-line title and icon-plus-word save state in the page header | Context was cluttered |
| ● One-word button labels; fuller meaning in `aria-label` | Labels wrapped |
| ● Section markers in light-bordered boxes everywhere; the section sign is never printed | Numbering was inconsistent and decorative |
| ● Fifteen category families (`cat-*`) with `badge-*` components, contrast-checked in both themes | The interface was grey by default |
| ● Artwork palette on its own paper, with label contrast checked | Graphics needed authority without touching controls |
| ● Text fields focus with a hue border and halo | The black ring around fields looked heavy |
| ● No side stripes anywhere: blockquote rule, sidebar marker, code-line marker, tab underline and dock markers removed | Side borders were the most repeated generated-looking defect |
| ● Tabs use the navigation current-state treatment | One current-state treatment everywhere |
| ● Page header limits; next section visible in the first screen; strongest content next | Heroes were overloaded |
| ● Pager component; descriptors, rail titles, breadcrumbs and footer links truncate to one line | Reflowing text made uneven stacks |
| ● One narrow band step (`band-narrow`) for sections, headers and footer | Per-page narrow paddings |
| ● Footer: compact bands, badge metadata, two-column minimum | Footers were wordy |
| ● Prompt input; dialog anatomy and proportions | Generic inputs and dialogs |
| Thresholds re-derived on the frame: `overlay-at` 600, `pair-at` 560, `toolbar-full-at` 840, `nav-inline-at` 936, `rails-at` 960; inspector docks at 880, both side regions at 1224 | The frame changed the container being measured; each region owns its threshold |
| ● Cards, neutral callouts, tables and pagers are hairline outlines on the page field; code, status and progress callouts are fills with no border | Each container draws its edge one way |
| ● Badges are `xs`-radius labels; pills are filter chips only; toasts are `md` panels | The capsule means "press" |
| Every component size and timing is a token (`control-xs`, `menu-w`, `modal-w`, `tooltip-delay`, `toast-duration`, …) | No build value lives in prose |
| Browser checks added to Accessibility | The frame and navigation rules are tested, not trusted |
| Removed: `shell`, `breakout`, `workspace-max-wide`, `nav-rail*`, `nav-dock*`, `nav-expanded-at`, `target-directional`, `overscan`, the colour ramps, the start-edge rail | Unnecessary once the frame and narrow structure were fixed |
| `duration-slow` 520 → 360 ms | Calmer, closer to the 300 ms norm, still interruptible |
| The conformance map moved out of this file | This file stands alone |

## Open questions

1. **A brand hue?** Only `primary` and `on-primary` would change, and category order would need re-checking against it.
2. **Search: local or remote?** The capsule reserves the slot and shortcut. A remote search needs its own loading, empty and error states.
3. **Dark first paint.** A blocking inline script reads `prefers-color-scheme` to avoid a flash. Confirm the CMS allows it, or set the theme server-side.
4. **Long strings.** Links, tabs and one-word labels are sized for English. German or Finnish may move `nav-inline-at` up; right-to-left layout is mechanical but untested.
5. **Print.** Unspecified. Likely: hide chrome, expand accordions, print link URLs, force light.
6. **More chart types.** Stacked bars, histograms, heatmaps and maps have tokens but no worked pattern.
7. **Artwork building blocks.** A shared shape vocabulary and grid would speed artwork up. Finished glyphs should not be shared, or every product's artwork would look the same.
