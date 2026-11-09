# Roadmap

## 1.1.0 — native builds

- Build the iOS, iPadOS and Android apps in CI (macOS runner with Xcode; Android SDK) and publish signed artefacts.
- Build and notarise the macOS app; cross-check the Tauri file-open path on macOS.
- Wire the Android `ScapeMedia` service through a device test with the screen off.
- Move status in `station.json` from `draft` to `stable` once the native apps pass on devices.

## 1.2.0 — collaboration and studio

- Sync Studio sessions between devices (today they stay on the device that recorded them).
- Field-level merge for concurrent edits to the same record.
- Version comparison view: two waveforms, one playhead, instant switch.
- Lyrics with timestamps, shown while listening.

## 1.3.0 — sharing

- Email delivery for invitations and share notifications (needs a mail transport setting).
- Share-page themes from the project's cover colour.
- Download watermarking for share links.

## Open questions

- Repository owner: `aidenlive` today; Station places products under a 52 organization. Moving it changes the package scope and image name (ADR 0011).
- FLAC encoding in the browser for recordings and edits, via WebAssembly.
