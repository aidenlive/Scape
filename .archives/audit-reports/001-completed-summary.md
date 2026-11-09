# 001 · Completed summary: Scape 1.0.0 build

Date: 2026-11-09 · Job: `.station/jobs/001-scape-1-0-build`

## Brief

Build a self-hosted, open-source workspace for unreleased music across web, iOS, iPadOS, Android and macOS.

## What was built

Server, offline-first client, Studio and edit suite, visualizers and exports, native shells, PWA, Docker and CI, as listed in `CHANGELOG.md` under 1.0.0.

## Verification

- Core unit tests: 9 pass.
- Server end-to-end test: pass (encryption at rest, Range streaming, renditions, sharing, collaboration, analytics, export, purge).
- Production build: pass.
- Headless Chrome: 15 of 15 steps, no console errors.

## Not done

- Native apps not built (no Xcode or Android SDK); Tauri passed `cargo check` on Linux only.
- Real stem separation not run (model download blocked in the build environment); the job pipeline and its error path were exercised.
- Docker image not built; its steps were run directly.
