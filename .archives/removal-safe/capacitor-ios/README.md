# capacitor-ios

`ios/` is the Capacitor 8 iOS project that hosted the web client in a WKWebView (1.0.0, PR #1).

It was replaced by the native SwiftUI app in `apps/apple`; the reasons are in `docs/decisions/0013-native-ios-app.md`. Restoring it isn't safe: `apps/native/capacitor.config.ts` no longer configures iOS, and `stream.scape.app` is now the native app's bundle identifier.
