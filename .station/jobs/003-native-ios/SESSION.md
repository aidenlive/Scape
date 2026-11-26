# 003 · Native iOS and iPadOS app

Status: ACTIVE

## Brief

Audit the iOS app and rebuild it as a native iOS 27 app following the Apple agent guide (`52-agents/@apple.xml`). The requirements:
- Liquid Glass and system navigation;
- no web views or imitations of native controls;
- adaptive layouts on every device size and orientation;
- the existing functionality preserved;
- a fit-and-finish pass with tests and visual verification.

## Decisions

- SwiftUI app plus the ScapeKit package, on the existing HTTP contract (ADR 0013).
- Records are kept as the server's JSON in a file-backed store rather than in SwiftData, so unknown fields round-trip and the sync rules match the web client exactly.
- Playback uses AVAudioEngine on local files. The server gains an `aac` rendition for metered networks.
- Deployment target is iOS 26, built with the iOS 27 SDK. The iOS 27-only SwiftUI APIs announced at WWDC26 weren't used because their signatures couldn't be checked here.
- Verification path: the person chose "write it unverified". GitHub Actions jobs don't start (billing), and this environment has no Xcode.

## Done

- `apps/ios`: an Xcode project with folder-synchronised groups, the ScapeKit package and its tests, the app (App, Data, Audio, Services, Components, Design, Features) and UI tests with a screenshot script.
- `tools/design/swift.mjs`: Swift tokens generated and drift-checked in `make validate`.
- Server: `aac` stream quality, with a test.
- Capacitor iOS archived; docs, the iOS guide, ADR 0013, the changelog and make targets (`ios`, `ios-test`, `ios-shots`).

## Active

The first compile with Xcode 27, fixing whatever it reports, then running the tests and screenshots.

## Blocked

The build, tests and screenshots need macOS with Xcode 27. Either GitHub Actions billing must be fixed (the macOS job is in CI), or the person runs `make ios-test ios-shots` themselves.

## Verification

- Server: `make validate` and the server tests (AAC rendition) pass.
- iOS: not compiled, not run, no screenshots. The code was reviewed by hand for API and concurrency mistakes only.

## Next actions

Run `make ios`, fix compile errors, run `make ios-test` against `make up`, run `make ios-shots`, review on an iPhone and an iPad, then set the job to DONE.
