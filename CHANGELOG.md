# Changelog

All notable changes, by version. Dates are UTC.

## [Unreleased]

### macOS
- The native SwiftUI app now builds for macOS and replaces the Tauri web view, which caused layout shift. It isn't Catalyst or the iPad app on Mac. It has:
  - a source-list sidebar and a Liquid Glass player bar with transport, a seekable waveform, loop, output and queue;
  - Now Playing in its own window, and a Settings window;
  - File, Playback and Go menus with keyboard shortcuts;
  - Space to play and pause, which steps aside while typing;
  - window-sized sheets, the App Sandbox and a Mac app icon.
- The project moved from `apps/ios` to `apps/apple`. `make apple` and `make mac` build it, and CI builds both destinations.
- Tauri is removed: the shell is archived, and its CI job, dependency, CORS default origins and web code paths are gone. The version check reads the Xcode project instead. ADR 0014.

### iOS and iPadOS
- A native SwiftUI app (`apps/apple`) replaces the Capacitor web view. It has:
  - tabs on iPhone and a sidebar on iPad, Liquid Glass controls, the mini player as the tab bar accessory, and Now Playing opening with a zoom;
  - an offline library with a sync engine, and the session token in the Keychain;
  - AVAudioEngine playback with independent pitch and tempo, varispeed, gapless A–B loops, stems with mute and solo, the Lock Screen, Control Center, AirPlay and background audio;
  - local-first imports from Files, "Open in Scape" and drag and drop, with resumable uploads;
  - quick recording, a multitrack Studio with click, count-in and an offline mixdown, an edit suite, and video export for social posts;
  - share links, people, listening stats with Swift Charts, notifications, search, settings and administration.
- Design tokens for Swift are generated from the same `tokens.json` as the web, including the high-contrast values.
- The server streams an `aac` rendition (MPEG-4 AAC 256 kbps) that Apple's decoders read natively.
- ADR 0013. Neither the iOS nor the macOS build has been compiled with Xcode yet; see `.station/STATUS.md`.

## [1.0.0] - 2026-11-09

First release.

### Library and listening
- Projects, nested folders, collections and playlists, with manual order, sorting, pinning, trash with restore and a ⌘K search that works offline.
- Cover art embedded in MP3, FLAC, M4A/ALAC, AIFF and WAV files becomes the track's artwork when it has none, including for files uploaded before this was added.
- Upload files or whole folders; filenames that match an existing track become new versions. Uploads are resumable and play from the device before they finish.
- Lossless storage of WAV, AIFF, FLAC, ALAC, WavPack and APE as well as lossy formats; a FLAC playback copy for formats a device can't decode and an optional 256 kbps Opus stream.
- Player with independent pitch, tempo and varispeed, A–B loops, gapless queueing, resume position, Media Session controls and stem mixing.
- Version switching at the same playhead position, non-destructive trim, timestamped and region notes on the waveform.

### Making
- Multitrack Studio: record with count-in and metronome, edit clips, mix down to a new version. Edit suite for trims, fades, gain and normalisation.
- AI stem separation with Demucs, run on the server.
- Visualizers and video exports for social posts.

### Sharing and collaboration
- Share links for projects, tracks and collections with passwords, expiry, play limits, downloads, version visibility, guest notes and required listener names.
- Project members as editor, commenter or listener; invitations; live activity notifications.
- Listening analytics per link, track and project.

### Platforms and agents
- One client for the web (installable PWA with share target and file handlers), iOS, iPadOS and Android (Capacitor) and macOS (Tauri). Native projects are configured, not yet built in CI.
- `scape` command line and MCP server with nine tools.

### Security and data
- Per-file AES-256-GCM encryption at rest in seekable chunks; offline audio encrypted on the device with a non-extractable key.
- ZIP export of a project or the whole library with originals, notes and a `scape.json` manifest.

### Design
- Neutral OKLCH palette on the 52 colour standard, lime as the one brand family, Geist and Geist Mono type, a monochrome mark and app icons, and low-chroma generated covers (ADR 0012).
- Project and collection actions stay on one row on phones.

### Station 1.2.1
- Manifest, project folder, decisions, guides, generated OpenAPI contract, Neue 2.0.0 design tokens with contrast checks, static public surface with `llm.txt`, and `make validate`.
- Packages renamed to `@aidenlive/scape-*`; image `ghcr.io/aidenlive/scape`.
- Removed the unused `SCAPE_PUBLIC_URL` setting.
- New development dependencies: `yaml`, `marked`, `playwright` (ADR 0008).
