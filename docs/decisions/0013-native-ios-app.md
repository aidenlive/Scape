# 0013. A native SwiftUI app for iOS and iPadOS

Status: Accepted · 2026-11-26 · Replaces the iOS part of [0002](0002-one-web-client-in-native-shells.md) · Extended to macOS by [0014](0014-native-macos-app.md), which also moved the app from `apps/ios` to `apps/apple`

## Context

The iOS app was the web client in a Capacitor WKWebView. It looked and behaved like a web page on a phone:
- navigation shifted the page instead of pushing views;
- tab bars, sheets and sliders were imitations of the system ones;
- there was no Liquid Glass;
- the content didn't adapt to iPad sizes;
- audio processing ran in an `AudioContext` that iOS suspends in the background;
- the session token sat in web storage.

iOS 27 also makes Liquid Glass and resizable iPhone apps the baseline. A web view can't follow either convention.

## Decision

Build iOS and iPadOS as a native SwiftUI app (`apps/ios`) on the existing HTTP contract:

- **ScapeKit**, a Swift package with no UI: models, an API client actor, Keychain token storage, an offline store that keeps records as JSON, and the sync engine. It follows the same sync rules as the web client.
- **System navigation:** `TabView` with the sidebar-adaptable style, a `NavigationStack` per tab, sheets and menus, and the mini player as the tab bar accessory.
- **Native audio:** AVAudioEngine playback with time-pitch and varispeed, MediaPlayer remote commands, and AVAudioSession background audio.
- **Shared tokens:** design tokens generated from the same `tokens.json` as the web, so both clients share one palette.
- **AAC rendition:** a new server stream quality, `aac` (MPEG-4 AAC 256 kbps), because Apple's decoders can't read the web's Opus/WebM rendition.

Android and macOS keep their shells for now. The Capacitor iOS project is archived.

## Consequences

- iOS screens and behaviour are now implemented twice: once in React, once in SwiftUI. The HTTP contract, the sync rules and the design tokens are shared. Contract changes need both clients updated, and the server contract test still guards the routes.
- Settings that only make sense on the web (density, text scale, keyboard shortcuts) aren't shown in the app, but are kept when settings are saved.
- Playback fetches the whole file before it starts. Lossless files on a slow link start later than streaming would. The AAC rendition on metered networks is the mitigation.
- Building the app needs macOS and Xcode 27. The cross-platform `make validate` still checks the generated Swift tokens.
