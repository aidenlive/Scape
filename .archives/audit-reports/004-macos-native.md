# 004 · macOS native audit

Date: 2026-11-27 · Job 003 (follow-up) · Station 1.2.1

## Finding

The macOS app on `main` was the web client in a Tauri 2 WKWebView (`apps/native/src-tauri`). It broke the request for a native macOS 27 Liquid Glass app the same way the Capacitor iOS shell had:
- the layout shifted while the web view loaded and re-laid out;
- the title bar, controls and menus were imitations;
- there was no Liquid Glass;
- it had no menu commands or Settings window, and couldn't open separate windows.

Job 003 replaced only the iOS shell and left Tauri in place. The person ran into the layout shift a second time.

## Change

| Area | Before | After |
|---|---|---|
| Client | Tauri WKWebView around `apps/web` | The SwiftUI app in `apps/apple`, built for `macosx` (not Catalyst, not "Designed for iPad") |
| Navigation | web sidebar | `TabView` (sidebar-adaptable) shown as a source list, with a `NavigationStack` per section |
| Player | web player bar | Liquid Glass `PlayerBar` with transport, waveform scrubbing, loop, AirPlay and queue |
| Now Playing | web overlay | `Window` scene (⌥⌘P, or double-click the bar) |
| Settings | web page | `Settings` scene (⌘,) using the same `SettingsView` |
| Commands | web shortcuts | File, Playback and Go menus; Space plays and pauses unless typing |
| Audio | Web Audio in WKWebView | AVAudioEngine; MediaPlayer for media keys and Now Playing |
| Drawing | — | Video frames drawn with Core Graphics and Core Text; images decoded with ImageIO (shared with iOS) |
| Sandbox | Tauri entitlements | App Sandbox with network client, audio input and user-selected files; hardened runtime |

Every iOS-only API is either routed through `Scape/Platform/Platform.swift` or inside `#if os(iOS)`. The Platform file and `Theme.swift` are the only places that import UIKit or AppKit (`MacScenes.swift` imports AppKit for the key monitor and is macOS-only).

## Removed

- `apps/native/src-tauri` → `.archives/removal-safe/tauri-macos/`.
- `@tauri-apps/cli` and the `mac:*` and `icons` scripts. The lockfile entries were pruned by `pnpm install --lockfile-only`, which only deleted lines.
- The `tauri-check` CI job, replaced by a macOS build step in the `apple` job.
- The Tauri and Cargo version pins, replaced by the Xcode `MARKETING_VERSION`.
- Tauri origins from the default `SCAPE_CORS_ORIGINS`.
- The web client's Tauri detection, file-open bridge and title-bar drag region.

## Verification

Not compiled or run: this environment has no Xcode, and GitHub Actions jobs don't start because of billing. `make validate` passes. Checked by script:
- every `#if` has a matching `#endif`;
- bracket balance holds, accounting for string interpolation;
- no UIKit symbol appears outside an iOS branch.

## Not done

- The first macOS build and a run on a Mac.
- A macOS UI test target.
- Developer ID signing and notarisation.
