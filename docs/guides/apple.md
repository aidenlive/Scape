# iOS, iPadOS and macOS

Scape for iPhone, iPad and Mac is one native SwiftUI app in `apps/apple`. A single Xcode target builds for iOS and for macOS (native AppKit-hosted SwiftUI, not Catalyst and not the iPad app on Mac). It talks to the same server and HTTP contract as the web client, keeps the library offline, and plays audio through AVAudioEngine. It contains no web view on any platform.

> **Not yet compiled.** The app was written in an environment without Xcode, so it has never been built or run on either platform. Expect a round of compile fixes on the first build with Xcode 27. Status and open items are in `.station/STATUS.md`.

## Build and run

Requirements: macOS 26.4 or later on Apple silicon, and Xcode 27 (iOS 27 and macOS 27 SDKs). The deployment targets are iOS 26 and macOS 26.

```sh
open apps/apple/Scape.xcodeproj    # pick a team under Signing & Capabilities, choose "My Mac" or a simulator, then Run
make apple                         # command-line builds for the iOS Simulator and macOS
make ios                           # iOS Simulator only
make mac                           # macOS only
make ios-test                      # ScapeKit unit tests, then the UI journey
make ios-shots                     # screenshots on several iPhones and iPads → docs/screenshots/ios/
```

The UI journey and the screenshots sign in with the development account, so start a seeded server first: `make build && make seed && make up`. Set `SCAPE_TEST_SERVER` if the server isn't on `localhost:8080`, and `DEVICES` to choose the simulators (`"iPhone 17 Pro|iPad Pro 13-inch (M5)"`).

## Layout

```
apps/apple/
├── Scape.xcodeproj/         folder-synchronised groups; no per-file entries to maintain
├── Config/
│   ├── Info.plist           iOS: background audio, microphone, scape:// links, "Open in Scape" for audio
│   ├── Info-macOS.plist     macOS: microphone, scape:// links, "Open With" for audio
│   └── Scape-macOS.entitlements   App Sandbox: network client, audio input, user-selected files
├── ScapeKit/                Swift package: no UI, testable with `swift test`
│   └── Sources/ScapeKit/    models, JSON, API client (actor), Keychain, LocalStore, SyncEngine, library rules, peaks
├── Scape/
│   ├── App/                 ScapeApp (scenes), AppModel (session and services), Router, MainView (tabs, sheets),
│   │                        MacScenes (Now Playing window, Settings window, menu commands)
│   ├── Platform/            Platform.swift: the only file that knows UIKit from AppKit
│   ├── Data/                Library (observed records), Mutations (sync ops), SettingsModel, Inbox
│   ├── Audio/               PlayerEngine (AVAudioEngine graph), Player (queue, Now Playing), Recorder, AudioAnalyzer
│   ├── Services/            AudioCache (stream cache and downloads), UploadCenter, ImageLoader, drag and drop
│   ├── Components/          artwork and generated covers, waveform, rows
│   ├── Design/              Tokens.generated.swift (from public/design/tokens.json) and Theme
│   └── Features/            Home, Library, Project, Track, Player, Sharing, Activity, Search, Settings,
│                            Record, Studio, Edit, Export, Onboarding
└── ScapeUITests/            iPhone and iPad: sign in → browse → play → Now Playing (portrait and landscape) → settings
```

## How it works

- **Navigation.** A `TabView` with the sidebar-adaptable style: tabs on iPhone, a sidebar on iPad and on Mac. The tabs are Home, Library, Studio, Activity and Search, and each one has its own `NavigationStack` driven by `Router`, so deep links (`scape://track/<id>`), notification links and share links all go through one place. On iPhone and iPad the mini player is the tab bar's bottom accessory; tapping it opens Now Playing with a zoom transition, and you swipe down to dismiss it.
- **Mac.** The same features in a Mac shape rather than a stretched iPad:
  - a resizable window with a unified toolbar and a source-list sidebar;
  - a Liquid Glass player bar along the bottom with transport, a seekable waveform, loop, output and queue;
  - Now Playing in its own window (⌥⌘P, or double-click the player bar);
  - a real Settings window (⌘,);
  - menu commands: File (New Project ⌘N, Import Audio ⌘O, Record ⇧⌘R), Playback (Play/Pause ⌘↩ or Space, Next/Previous ⌘→/⌘←, skip ⌥⌘→/⌥⌘←, loop ⌘L, Queue ⌥⌘U) and Go (sections ⌘1–⌘4, Search ⌘F).
  Space plays and pauses unless a text field is being edited. Sheets open at window-sized frames. There is no audio session on macOS; the engine uses the selected output device, and the Now Playing widget and media keys work through MediaPlayer as on iOS. The app runs in the App Sandbox with hardened runtime.
- **Liquid Glass.** System bars, the tab bar, sheets and menus come from the system. Custom glass is used only for controls that float over content: transport buttons (`.glass` and `.glassProminent`, grouped in a `GlassEffectContainer`), the scrub time readout and banners. Content such as artwork, waveforms and lists stays solid.
- **Design tokens.** Colours, spacing and radii come from the same `tokens.json` as the web. `tools/design/swift.mjs` writes `Tokens.generated.swift`. Each colour is dynamic: light, dark, and the high-contrast values when Increase Contrast is on. Type uses system text styles, so Dynamic Type scales everything; timecodes use monospaced digits.
- **Offline-first sync.** `LocalStore` keeps every record as the JSON the server sent, so fields from newer servers survive edits. It also keeps the outbox of unsent changes. `SyncEngine` pushes the outbox, pulls by revision, prunes records the account can no longer see, and listens to the event stream. Views never write records directly; `Mutations` turns each change into a sync op, which is applied locally at once.
- **Playback.** `PlayerEngine` connects file players → submix → varispeed → time-pitch → output. Pitch and tempo are independent, varispeed changes both together, A–B loops are scheduled ahead so they repeat without a gap, and stems play as several players in sync with mute and solo. Background audio, the Lock Screen, Control Center, AirPlay and headphone unplug behave like a system player on iOS; on the Mac, media keys, the Now Playing menu-bar item and AirPlay do. AVAudioEngine needs a local file, so playback fetches the version first:
  - lossless by default;
  - AAC on cellular or Low Data Mode, using the server's `aac` rendition (an `.m4a` Apple decodes natively);
  - a server rendition for containers Apple can't read.
- **Imports.** Imports come from Files (or the Mac's Open panel, ⌘O), from "Open in Scape" / Finder's Open With, and from drag and drop. Each file is copied in, analysed on device (format and waveform) and is playable at once. Its version record exists before the upload finishes. Uploads go in resumable 8 MiB parts, continue after a relaunch, and finish briefly in the background.
- **Studio.** Multitrack sketches stored on the device. You can record over the mix with a click and count-in; takes are aligned using the device's measured input and output latency plus your own offset. Clips drag along the timeline, snapping to the beat. Bouncing renders an offline mixdown and adds it to the library as a version.
- **Accessibility.**
  - VoiceOver labels on every icon button.
  - The waveform is adjustable like a slider; notes and clips have custom actions.
  - Reduce Motion replaces springs with fades.
  - Increase Contrast uses the high-contrast tokens.
  - Every hit target is at least 30 pt.
  - On the Mac, every toolbar and player-bar button has a tooltip, and every command is in the menu bar with a keyboard shortcut, so Full Keyboard Access and Voice Control reach all of it.

## Testing

- `swift test --package-path apps/apple/ScapeKit`: library rules (the same expectations as `packages/core`), formatting, peaks, record decoding with missing and unknown fields, offline edits surviving a pull, persistence, server address parsing.
- `ScapeUITests` (iPhone and iPad): the main journey against a seeded server, attaching screenshots in portrait and landscape; plus launch performance.
- `apps/apple/scripts/screenshots.sh`: runs the journey on each simulator in `DEVICES` and exports the screenshots.
- The macOS build is checked in CI (`apple` job) but has no UI test target yet; check it by hand with the journey above.
