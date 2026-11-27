# tauri-macos

`src-tauri/` is the Tauri 2 shell that hosted the web client in a WKWebView on macOS (1.0.0, PR #1).

It was replaced by the native SwiftUI app in `apps/apple`, which now builds for macOS as well as iOS and iPadOS; the reasons are in `docs/decisions/0014-native-macos-app.md`. Restoring it isn't safe: the version check, CI job and `@tauri-apps/cli` dependency were removed, the web client no longer has Tauri code paths, and the native Mac app uses the same `scape://` scheme and the bundle identifier `stream.scape.app`.
