# Platforms

Scape ships one client — the React app in `apps/web` — on five platforms. The interface, audio engine, offline database and sync are shared; each shell adds what only the OS can do.

| | Web / PWA | iOS & iPadOS | Android | macOS |
| --- | --- | --- | --- | --- |
| Shell | browser | Capacitor 8 (WKWebView) | Capacitor 8 (Android WebView) | Tauri 2 (WKWebView) |
| Project | served by the server | `apps/native/ios` | `apps/native/android` | `apps/native/src-tauri` |
| Receive files | drag & drop, Share Target (Android Chrome / installed PWA), File Handling (desktop PWA) | "Open in Scape" / Files / AirDrop (document types) | Share sheet, "Open with" (`SEND`, `SEND_MULTIPLE`, `VIEW` intents) | Finder "Open With", Dock drop, CLI args |
| Background audio | browser-dependent | `UIBackgroundModes: audio` | `MediaPlaybackService` foreground service (`ScapeMedia` plugin) | native |
| Lock screen / media keys | Media Session API | Media Session (WKWebView) | Media Session + `MediaSession` in the service | Media Session |
| Microphone | `getUserMedia` | `NSMicrophoneUsageDescription` | `RECORD_AUDIO` | entitlement + usage description |

Native apps start at a sign-in screen where the user enters their Scape server address. The server must allow the shell's origin — the default `SCAPE_CORS_ORIGINS` already includes `capacitor://localhost`, `https://localhost` and the Tauri origins.

## Web

```sh
pnpm build && pnpm start
```

The service worker (`apps/web/public/sw.js`) caches the app shell for offline launches; it never caches `/api/*`. Audio offline is handled by the app's encrypted IndexedDB store, not the service worker. The service worker registers only in production builds and never inside native shells.

## iOS & iPadOS

Requires macOS with Xcode 16+.

```sh
pnpm i
pnpm --filter @aidenlive/scape-native ios          # builds web, cap sync, opens Xcode
```

Then select a team under *Signing & Capabilities* and run. The project uses Swift Package Manager (no CocoaPods). If you ever need to regenerate it: `cd apps/native && npx cap add ios --packagemanager SPM` and re-apply the `Info.plist` keys listed below.

Configured in `ios/App/App/Info.plist`: `UIBackgroundModes` → `audio`; `NSMicrophoneUsageDescription`; `CFBundleDocumentTypes` for `public.audio`, MP3, WAV, AIFF/AIFC, FLAC, M4A/MPEG-4 audio (rank *Alternate*); `UIFileSharingEnabled`; `LSSupportsOpeningDocumentsInPlace = false` (opened files are copied in).

## Android

Requires the Android SDK (API 36) and JDK 21, or Android Studio.

```sh
pnpm --filter @aidenlive/scape-native android         # open in Android Studio
pnpm --filter @aidenlive/scape-native android:build   # ./gradlew assembleDebug
```

`AndroidManifest.xml` adds `RECORD_AUDIO`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, `POST_NOTIFICATIONS`, `WAKE_LOCK`, share/view intent filters for `audio/*`, `adjustResize`, and the `MediaPlaybackService`. Edge-to-edge is handled by Capacitor's `SystemBars` (`insetsHandling: native`, `viewport-fit=cover`), so the web app's `env(safe-area-inset-*)` padding applies.

### `ScapeMedia` plugin

Android WebViews may be throttled once the screen turns off. `ScapeMediaPlugin` + `MediaPlaybackService` keep a foreground media service (with a partial wake lock and a framework `MediaSession`) alive while audio plays:

```js
const media = window.Capacitor?.Plugins?.ScapeMedia;
await media?.start({ title, artist, album, playing: true });   // when playback starts
await media?.update({ title, artist, album, playing });       // on track / state change
await media?.stop();                                           // when playback stops
media?.addListener('action', ({ action }) => { /* play | pause | next | previous | stop */ });
```

## macOS

Requires macOS 12+, Rust (stable) and Xcode command-line tools.

```sh
pnpm --filter @aidenlive/scape-native mac:dev      # dev window against Vite on :5173
pnpm --filter @aidenlive/scape-native mac:build    # universal .app + .dmg in src-tauri/target
```

For a universal build first run `rustup target add aarch64-apple-darwin x86_64-apple-darwin`. Signing and notarisation use the standard Tauri variables (`APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID`).

The window uses an overlay title bar (`titleBarStyle: Overlay`, hidden title). Elements that should drag the window need the `data-tauri-drag-region` attribute (Tauri does not honour `-webkit-app-region`). The app is sandboxed (`Entitlements.plist`: app sandbox, network client, audio input, user-selected files, Downloads). File associations cover WAV, AIFF, FLAC, MP3, M4A, Ogg and Opus.

Opened files reach the web app through two commands defined in `src-tauri/src/lib.rs`: `pending_open_files` (files received before the UI loaded) and `read_file`, which only serves paths the user explicitly opened with Scape; new opens are announced with the `scape://open-files` event. `apps/web/src/lib/inbox.ts` (`installNativeFileOpen`) consumes both.

Icons are generated from `apps/native/resources/icon-1024.png` with `pnpm --filter @aidenlive/scape-native icons`.

## Known limitations

- **Native builds are not verified in CI.** The Android project, the `ScapeMedia` Java sources and the iOS project were generated and configured on Linux without the Android SDK or Xcode; they have not been compiled or run on devices. The Tauri crate passes `cargo check` on Linux; the macOS-only `RunEvent::Opened` path was not compiled.
- **iOS background audio with DSP.** Playback uses a plain `<audio>` element by default, which keeps playing in the background. Features that need Web Audio (pitch shift, varispeed, stems, the visualizer) route audio through an `AudioContext`, which iOS may suspend when the app is backgrounded or the screen locks.
- **Android audio with the screen off** depends on the app calling the `ScapeMedia` plugin; without it some devices pause the WebView after a few minutes.
- **Formats.** Codec support follows each platform's webview; anything not universally decodable is streamed from the server's FLAC playback rendition, which requires ffmpeg on the server. Locally imported files that the device can't decode play only after upload.
- **Token storage.** Native shells keep the session token in the webview's app-private storage, not the iOS Keychain / Android Keystore.
- **Push notifications** are in-app (Server-Sent Events) only; there is no APNs/FCM integration, by design (no proprietary dependencies).
