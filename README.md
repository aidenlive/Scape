# Scape

**The home for music in progress.**

Demos, bounces, rough mixes, the 3 a.m. voice memo that became the chorus — unreleased music lives in a hundred places: chat threads, cloud folders, the downloads folder, a phone nobody backs up. Scape gives it one place. Upload anything, hear it instantly in full quality, keep every version, leave notes at the exact second they matter, and share privately with the people who need to hear it — on infrastructure you own.

Scape is open source (AGPL-3.0-or-later) and self-hostable. One small Node server, one SQLite database, one folder of encrypted audio. No accounts with us, no feature gates, no lock-in.

---

## What it does

**Library**
- Projects, nested folders, collections and playlists, with manual ordering, sorting, pinning and trash with restore.
- Drag-and-drop or pick files; filenames like `night_drive_v3.wav` are grouped into one track with versions automatically.
- Full-text fuzzy search across tracks, projects, tags and notes — runs locally, works offline.
- Export a project or your whole library as a zip with originals, every version, stems, notes and a `scape.json` manifest.

**Listening**
- Lossless first: WAV, AIFF, FLAC, ALAC, WavPack, APE and every common lossy format. Originals are stored bit-exact; formats a device can't decode get a lossless FLAC playback copy. An optional Opus 256 kbps "high" rendition saves data on the go.
- Range-streamed playback from encrypted storage, gapless queueing, resume position, Media Session (lock screen, headphones, keyboard media keys).
- Independent **pitch** (±12 semitones, cents), **tempo** (time-stretch) and **speed** (varispeed), A–B looping, non-destructive trim.
- Waveforms everywhere, with timestamped and region notes pinned to them.

**Making**
- Multitrack recording and a lightweight editing suite, mixdowns saved as new versions.
- AI stem separation with [Demucs](https://github.com/facebookresearch/demucs) — running on your server, not someone else's.
- Audio visualizers and video/image exports for social posts.

**Sharing & collaboration**
- Share links for a track, project or collection: password protection, expiry, play limits, download on/off, version visibility, guest notes, required listener name, instant revocation.
- Invite collaborators per project as editor, commenter or listener.
- Listening analytics (plays, unique listeners, completion, per-link and per-track breakdowns) and live activity notifications.

**Everywhere, offline**
- One codebase across Web, iOS, iPadOS, Android and macOS.
- Offline-first: the whole library is local; edits queue and sync when you're back online. Downloaded audio is encrypted on-device with a non-extractable key.

## Architecture

```mermaid
flowchart LR
  subgraph Clients
    W[Web / PWA]
    C[Capacitor<br/>iOS · iPadOS · Android]
    T[Tauri<br/>macOS]
  end
  subgraph Client core [Shared web app]
    UI[React UI] --> ST[(IndexedDB<br/>records · outbox ·<br/>encrypted audio)]
    UI --> EN[Audio engine<br/>Web Audio · pitch worklet]
  end
  W & C & T --> UI
  ST -- "sync push / pull · SSE" --> API
  EN -- "signed range streams" --> API
  subgraph Server [Scape server · Node 22]
    API[Fastify API] --> DB[(SQLite<br/>node:sqlite)]
    API --> BS[(Encrypted blob store<br/>AES-256-GCM chunks)]
    API --> FF[ffmpeg<br/>probe · peaks · renditions]
    API --> DM[Demucs worker<br/>stems]
  end
```

- `packages/core` — the shared domain model, API contract, audio/waveform utilities, permissions and settings.
- `apps/server` — the self-hostable API and web host.
- `apps/web` — the client used by every platform.
- `apps/native` — Capacitor (iOS, iPadOS, Android) and Tauri (macOS) shells.
- `docker/` — production images.

Deeper reading: [docs/architecture.md](docs/architecture.md) (sync, encryption, sharing), [docs/self-hosting.md](docs/self-hosting.md), [docs/platforms.md](docs/platforms.md).

## Quick start

Requirements: Node.js ≥ 22.13, pnpm 10, and `ffmpeg`/`ffprobe` on the `PATH` (recommended — without them Scape still works, but relies on the browser for waveforms and can't create playback renditions).

```sh
pnpm i
pnpm build
pnpm start          # http://localhost:8080
```

The first account you create becomes the administrator. Your data lives in `apps/server/data` (or `SCAPE_DATA_DIR`). **Back up `secret.key`** in that folder — it encrypts every audio file.

With Docker:

```sh
docker compose -f docker/docker-compose.yml up -d
```

## Development

```sh
pnpm dev            # server on :8080 (tsx watch) + Vite on :5173 with /api proxied
pnpm typecheck
pnpm test           # core unit tests + server end-to-end tests (needs ffmpeg)
```

## Platform builds

| Platform | Shell | Command |
| --- | --- | --- |
| Web / PWA | browser | `pnpm build` — served by the server |
| iOS & iPadOS | Capacitor | `pnpm --filter @aidenlive/scape-native ios` (macOS + Xcode) |
| Android | Capacitor | `pnpm --filter @aidenlive/scape-native android` (Android Studio / SDK) |
| macOS | Tauri | `pnpm --filter @aidenlive/scape-native mac:build` (macOS + Rust) |

Native apps ask for your server's address at sign-in. See [docs/platforms.md](docs/platforms.md) for signing, permissions and known limitations.

## Status

Verified in this repository: core unit tests, a server end-to-end test (encrypted range streaming, lossless renditions, sharing, collaboration, analytics, export, purge), a full production build, and a headless-Chrome run through sign-up, upload, versioning, playback with pitch shift, notes, the visualizer, share links (mobile, guest playback) and offline launch.

Known limitations in 1.0:
- **Native builds are configured but not yet built in CI.** The Android and iOS projects and the Tauri shell are generated and configured; only `cargo check` for Tauri ran here. Build them on a machine with the platform SDKs.
- **Studio sessions are local to the device** that recorded them. Mixdowns and recordings you save become synced versions.
- **Browsers can't encode FLAC**, so recordings and edits are saved as WAV (16/24/32-bit float).
- **Stem separation downloads its model** (80–300 MB) the first time each model is used, so the server needs outbound internet once.

## License

Scape is licensed under the **GNU Affero General Public License v3.0 or later** ([LICENSE](LICENSE)).

The AGPL was chosen deliberately. Scape is network software — most people will use it through a server rather than by running a binary — and the AGPL makes sure that anyone who modifies Scape and offers it to others over a network shares those improvements too. You can self-host it, modify it and run it commercially; you just can't turn it into a closed service.

Third-party components keep their own licenses: Demucs (MIT), ffmpeg (LGPL/GPL depending on build), fonts via Fontsource (SIL OFL).
