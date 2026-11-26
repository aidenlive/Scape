# Status

Scape 1.0.0 · `draft` · 2026-11-09 · Station 1.2.1

## Passes

| Check | How | Result |
|---|---|---|
| Lockfile, design tokens and contrast, OpenAPI, site, version, dev logins, typecheck, lint, unit and contract tests | `make validate` | Green, here and in a fresh checkout |
| Browser checks: main flows, offline, sharing on a phone, layout at 1440×900 and 390×844 in dark and light, 30px hit areas, reduced motion | `make build && make e2e` | Green, here and in a fresh checkout |
| Release archive from tracked files | `make dist` | `dist/scape-1.0.0.zip` + `.sha256` |

## Open

| Item | Owner | Note |
|---|---|---|
| Native iOS app: first Xcode 27 build, tests and screenshots (job 003) | aidenlive | Written without Xcode; `make ios ios-test ios-shots` on a Mac, or CI once Actions billing works |
| Native builds on devices (Android, macOS) | aidenlive | No Xcode or Android SDK where 1.0.0 was built; Tauri passes `cargo check` on Linux. Status stays `draft` until these run on devices |
| Real Demucs separation | aidenlive | The model download was blocked in the build environment; the job pipeline and its failure path are tested |
| Docker image build | aidenlive | Its steps were run directly, not through `docker build` |
| Move to a 52 organization | aidenlive | `organization` is `aidenlive`, the current owner; changing it renames packages (§13) and images |
| Sponsor | aidenlive | Slot open; README and landing page say so |

## Jobs

| Job | Status |
|---|---|
| [001 · Scape 1.0 build](jobs/001-scape-1-0-build/SESSION.md) | DONE |
| [002 · Station 1.2.1 conformance](jobs/002-station-conformance/SESSION.md) | DONE |
| [003 · Native iOS and iPadOS app](jobs/003-native-ios/SESSION.md) | ACTIVE |
