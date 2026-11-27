# 003 · Native Apple app (iOS, iPadOS, macOS)

Status: ACTIVE

## Brief

Audit the iOS app and rebuild it as a native iOS 27 app following the Apple agent guide (`52-agents/@apple.xml`). The requirements:
- Liquid Glass and system navigation;
- no web views or imitations of native controls;
- adaptive layouts on every device size and orientation;
- the existing functionality preserved;
- a fit-and-finish pass with tests and visual verification.

Follow-up (2026-11-27): macOS was still the Tauri web view and showed layout shift. The person asked for real native iOS 27 and macOS 27 Liquid Glass apps.

## Decisions

- SwiftUI app plus the ScapeKit package, on the existing HTTP contract (ADR 0013).
- Records are kept as the server's JSON in a file-backed store rather than in SwiftData, so unknown fields round-trip and the sync rules match the web client exactly.
- Playback uses AVAudioEngine on local files. The server gains an `aac` rendition for metered networks.
- macOS is the same SwiftUI target built for `macosx` (not Catalyst), with a Mac shape: a sidebar, a glass player bar, a Now Playing window, a Settings scene and menu commands (ADR 0014). Platform differences live in `Scape/Platform/Platform.swift`. Tauri is archived.
- Deployment targets are iOS 26 and macOS 26, built with the 27 SDKs. The iOS 27-only SwiftUI APIs announced at WWDC26 weren't used because their signatures couldn't be checked here.
- Verification path: the person chose "write it unverified". GitHub Actions jobs don't start (billing), and this environment has no Xcode.

## Done

- `apps/apple` (was `apps/ios`): an Xcode project with folder-synchronised groups, the ScapeKit package and its tests, the app (App, Data, Audio, Services, Components, Design, Features) and UI tests with a screenshot script.
- `tools/design/swift.mjs`: Swift tokens generated and drift-checked in `make validate`.
- Server: `aac` stream quality, with a test.
- Capacitor iOS archived; docs, the iOS guide, ADR 0013, the changelog and make targets (`ios`, `ios-test`, `ios-shots`).
- macOS: the platform layer, a Mac shell (player bar, Now Playing window, Settings window, commands, Space to play), a Core Graphics/Core Text video renderer, ImageIO image decoding, an Info.plist, sandbox entitlements and Mac icons. Tauri is archived, with its CI job, dependency, version pins, CORS defaults and web code paths removed. The Apple guide replaces the iOS guide. ADR 0014. `make apple` / `make mac`, and CI builds both destinations.

## Active

The first compile with Xcode 27 for both iOS and macOS, fixing whatever it reports, then running the tests and screenshots.

## Blocked

The build, tests and screenshots need macOS with Xcode 27. Either GitHub Actions billing must be fixed (the macOS job is in CI), or the person runs `make apple ios-test ios-shots` themselves.

## Verification

- Server: `make validate` and the server tests (AAC rendition) pass.
- iOS and macOS: not compiled, not run, no screenshots. The code was reviewed by hand for API and concurrency mistakes only.

## Next actions

Run `make apple`, fix compile errors, run `make ios-test` against `make up`, run `make ios-shots`, review on an iPhone, an iPad and a Mac, then set the job to DONE.
