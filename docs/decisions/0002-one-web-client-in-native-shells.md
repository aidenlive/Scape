# 0002. One web client inside native shells

Status: Accepted · 2026-11-09 · iOS and iPadOS superseded by [0013](0013-native-ios-app.md), macOS by [0014](0014-native-macos-app.md)

## Context

Scape must work on the web, iOS, iPadOS, Android and macOS with a consistent experience and synchronised state. Five separate native apps would mean five implementations of sync, offline storage, the audio engine and every screen.

## Decision

Build one React client (`apps/web`) and ship it in thin native shells: Capacitor for iOS, iPadOS and Android, Tauri for macOS. The shells add what the web can't: background audio (iOS background mode, an Android foreground media service), file associations, share targets and native file opening. The client adapts conventions (modifier keys, safe areas, titlebar drag regions, haptics) from `apps/web/src/lib/platform.ts`.

## Consequences

- One implementation of every feature; a fix lands on every platform at once.
- Platform feel depends on the web layer; controls follow Neue rather than UIKit or Material.
- Native behaviour that the web can't reach needs a small plugin per platform (`ScapeMedia` on Android).
- Native builds need each platform's SDK; they are configured here but not yet built in CI (see `ROADMAP.md`).
