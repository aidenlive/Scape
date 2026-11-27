# 0014. macOS joins the native SwiftUI app

Status: Accepted · 2026-11-27 · Replaces the macOS part of [0002](0002-one-web-client-in-native-shells.md) · Extends [0013](0013-native-ios-app.md)

## Context

After [0013](0013-native-ios-app.md), macOS was still the web client in a Tauri WKWebView. It had the same problems the iOS shell had:
- the layout shifted while the web view loaded and re-laid out;
- controls, menus and the title bar were imitations of the system ones;
- there was no Liquid Glass;
- it didn't follow Mac conventions such as menu commands, a Settings window and separate windows.

The SwiftUI app already had everything a Mac app needs except a Mac shape: ScapeKit was built for macOS 26, and AVAudioEngine, MediaPlayer and Keychain work the same on both platforms.

## Decision

Build the existing SwiftUI target for macOS as well (`SUPPORTED_PLATFORMS` adds `macosx`). It is a native macOS app, not Catalyst and not the iPad app on Mac. Move the project from `apps/ios` to `apps/apple`.

- **One codebase, one platform file.** `Scape/Platform/Platform.swift` is the only file that imports UIKit or AppKit. It covers images (ImageIO), pasteboard, URL opening, background work, the audio session (iOS only), toolbar placements, text-entry traits, width classes and sheet sizes. Features call these helpers and don't check the platform themselves, except where the interaction itself differs.
- **Mac shape.** On the Mac the app has:
  - the sidebar-adaptable `TabView`, shown as a source list;
  - a Liquid Glass player bar in place of the tab-bar accessory;
  - Now Playing in a `Window` scene;
  - a `Settings` scene;
  - menu commands with keyboard shortcuts;
  - Space plays and pauses, except while a text field is being edited;
  - window-sized sheets.
- **Portable drawing.** The video renderer draws with Core Graphics and Core Text, and images decode through ImageIO, so neither path depends on UIKit.
- **Sandbox.** The App Sandbox allows the network client, audio input and user-selected files, with hardened runtime.
- **Tauri removed.** The shell is archived in `.archives/removal-safe/tauri-macos/`. Its CI job, version pins, dependency, CORS default origins and the web client's Tauri code paths are removed. The version check now reads the Xcode project's `MARKETING_VERSION`.

## Consequences

- macOS is now implemented in SwiftUI alongside iOS. A feature added to the Apple app reaches iPhone, iPad and Mac together. The web client remains the browser and Android client.
- Features that use iOS-only APIs must go through `Platform.swift` or an `#if os(iOS)` block, or the macOS build fails. CI builds both destinations so this is caught.
- The UI test target covers iPhone and iPad only. The Mac is checked by building it and by hand until a macOS test target exists (`ROADMAP.md`).
- Mac distribution needs signing and notarisation with a Developer ID or Mac App Store profile. The Tauri `.dmg` pipeline is gone.
