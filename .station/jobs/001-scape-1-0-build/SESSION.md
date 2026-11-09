# 001 · Scape 1.0 build

Status: DONE · Owner: aidenlive · Opened 2026-11-09 · Closed 2026-11-09

## Objective

Build Scape: a self-hosted, open-source workspace for unreleased music on the web, iOS, iPadOS, Android and macOS, modelled on [untitled]'s workflow with its own identity.

## Completed

- Server: node:sqlite, chunked AES-256-GCM blob store, resumable uploads, Range streaming with signed URLs, ffmpeg probing, peaks and renditions, offline sync, sharing, collaboration, analytics, notifications, Demucs stems, ZIP export.
- Client: offline-first React app, playback engine with pitch worklet, library, tracks, versions, notes, sharing, analytics, settings, search, Studio, edit suite, visualizers, social export.
- Shells: Capacitor iOS and Android projects, Tauri macOS; PWA; Docker; CI.
- Merged to `main` in PR #1.

## Active

None.

## Blockers

None.

## Decisions

ADRs 0001–0006 in `docs/decisions/`.

## Files changed

The whole repository (initial build); see PR #1.

## Verification

- Core unit tests and the server end-to-end test passed.
- Production build passed.
- Headless Chrome run through sign-up, upload, versioning, playback with pitch shift, notes, visualizer, share link, guest playback and offline launch: 15 of 15 steps.

## Next actions

Bring the repository to Station 1.2.1: job 002.
