# 003 · iOS audit and native rebuild

Date: 2026-11-26 · Job: `.station/jobs/003-native-ios` · Guide: `52-agents/@apple.xml`

## Brief

Audit the iOS app against iOS 27 standards and rebuild it as a native app.

## Findings (Capacitor app, 1.0.0)

| Area | Finding |
|---|---|
| Architecture | The web client in a WKWebView. Every screen, control and transition was HTML. |
| Navigation | Route changes replaced page content and scrolled the document: the "page-shifting" reported. There was no `NavigationStack` back-swipe, no large titles, and no tab-bar state per tab. |
| Controls | Tab bar, sheets, sliders, switches, menus and toasts were CSS imitations. No haptics, no context menus, no swipe actions. |
| Liquid Glass | None. Translucency was a CSS blur. iOS 27 makes Liquid Glass mandatory for apps built with its SDK. |
| Adaptivity | One responsive web layout. No size classes, no iPad sidebar, and the iPhone landscape and resizable-window behaviour iOS 27 expects was missing. |
| Audio | `<audio>` plus Web Audio. Pitch, varispeed and stems ran in an `AudioContext` that iOS suspends in the background. Lock Screen controls were limited. |
| Security | Session token in web storage, not the Keychain. |
| Accessibility | Web ARIA through WKWebView. Dynamic Type, Increase Contrast and Reduce Motion were not followed natively. |
| Files | "Open in" worked through the web layer. No drag and drop on iPad. |

## Changes

The native SwiftUI app described in `docs/guides/ios.md`, ADR 0013 and the 1.0.0 → Unreleased changelog entry. The web, Android and macOS clients are unchanged. The server gains an `aac` rendition.

## Feature coverage

| Web feature | Native |
|---|---|
| Library, folders, collections, playlists, shared, starred, trash, search | Yes |
| Uploads (local-first, resumable), versions, current version | Yes |
| Player: queue, shuffle, repeat, loop A–B, pitch, tempo, varispeed, stems, resume | Yes, with Lock Screen and AirPlay |
| Timestamped and region notes, resolve, edit | Yes |
| Share links with all permissions, guest listening, guest notes and downloads | Yes |
| Members and roles, invitations | Yes |
| Analytics and notifications | Yes (Swift Charts) |
| Settings (synced), account, sessions, administration | Yes, except web-only settings (density, text scale, shortcuts), which are preserved |
| Quick record, multitrack Studio, edit suite (trim, fades, gain) | Yes |
| Visualizers and social exports | Video export (story and square). The web's live visualizer styles are not ported. |
| Offline downloads, storage management | Yes |

## Verification

Not compiled or run: there is no Xcode here, GitHub Actions doesn't start jobs, and the person chose to proceed without verification. The code was reviewed by hand for known API and concurrency mistakes. The server change is tested.

## Not done

- First build, unit and UI tests, and screenshots on iPhone and iPad simulators.
- The iOS 27-only SwiftUI APIs (toolbar visibility priority, reorderable containers, the NowPlaying framework) weren't used: their signatures couldn't be checked against documentation here.
- Push notifications (needs an APNs relay from the self-hosted server), widgets, App Intents and a Share extension.
