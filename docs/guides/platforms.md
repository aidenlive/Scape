# Platforms

Scape has two clients on one HTTP contract: the React app in `apps/web` (the browser, and Android in a Capacitor shell) and a native SwiftUI app in `apps/apple` (iOS, iPadOS and macOS, no web view).

| | Web / PWA | iOS & iPadOS | Android | macOS |
| --- | --- | --- | --- | --- |
| Client | browser | native SwiftUI (no web view) | Capacitor 8 (Android WebView) | native SwiftUI (no web view) |
| Project | served by the server | `apps/apple` | `apps/native/android` | `apps/apple` (same target) |
| Receive files | drag & drop, Share Target (Android Chrome / installed PWA), File Handling (desktop PWA) | "Open in Scape" / Files / AirDrop (document types) | Share sheet, "Open with" (`SEND`, `SEND_MULTIPLE`, `VIEW` intents) | Finder "Open With", Open panel (⌘O), drag and drop |
| Background audio | browser-dependent | `UIBackgroundModes: audio` | `MediaPlaybackService` foreground service (`ScapeMedia` plugin) | native (AVAudioEngine) |
| Lock screen / media keys | Media Session API | MediaPlayer (Now Playing, remote commands) | Media Session + `MediaSession` in the service | MediaPlayer (Now Playing, media keys) |
| Microphone | `getUserMedia` | `NSMicrophoneUsageDescription` | `RECORD_AUDIO` | sandbox audio-input entitlement + usage description |

Native apps start at a sign-in screen where the user enters their Scape server address. The Android shell's origin must be allowed by the server — the default `SCAPE_CORS_ORIGINS` includes `capacitor://localhost` and `https://localhost`. The SwiftUI app makes plain HTTP requests, so CORS doesn't apply to it.

## Web

```sh
pnpm build && pnpm start
```

The service worker (`apps/web/public/sw.js`) caches the app shell for offline launches; it never caches `/api/*`. Audio offline is handled by the app's encrypted IndexedDB store, not the service worker. The service worker registers only in production builds and never inside native shells.

## iOS, iPadOS and macOS

One native SwiftUI app, not the web client in a shell. Build, test and architecture: [the Apple guide](apple.md). The shells it replaced are archived: Capacitor iOS in `.archives/removal-safe/capacitor-ios/`, Tauri macOS in `.archives/removal-safe/tauri-macos/`.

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

## Known limitations

- **Android is not verified in CI.** The Android project and the `ScapeMedia` Java sources were generated and configured on Linux without the Android SDK; they have not been compiled or run on devices.
- **iOS, iPadOS and macOS:** see [the Apple guide](apple.md) for what has and hasn't been verified.
- **Background audio with DSP (Android).** Playback uses a plain `<audio>` element by default, which keeps playing in the background. Features that need Web Audio (pitch shift, varispeed, stems, the visualizer) route audio through an `AudioContext`, which iOS may suspend when the app is backgrounded or the screen locks.
- **Android audio with the screen off** depends on the app calling the `ScapeMedia` plugin; without it some devices pause the WebView after a few minutes.
- **Formats.** Codec support follows each platform's webview; anything not universally decodable is streamed from the server's FLAC playback rendition, which requires ffmpeg on the server. Locally imported files that the device can't decode play only after upload.
- **Token storage.** The Android shell keeps the session token in the webview's app-private storage, not the Android Keystore. The Apple app uses the Keychain.
- **Push notifications** are in-app (Server-Sent Events) only; there is no APNs/FCM integration, by design (no proprietary dependencies).
