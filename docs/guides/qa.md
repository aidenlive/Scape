# Quality checks

## The gate

`make validate` runs every automated check, in this order, and stops at the first failure. CI runs the same target.

| Step | Command | Fails when |
|---|---|---|
| Lockfile platforms | `node tools/lockfile/check.js` | Cross-platform native binaries (esbuild, rollup) are missing from `pnpm-lock.yaml`, or the lockfile was regenerated wholesale |
| Design tokens | `node tools/design/build.mjs --check` | The pinned Neue copy no longer matches its checksum, a contrast pair falls below its minimum, or a generated token file is stale |
| Site | `node --experimental-strip-types tools/openapi/build.mjs --check` and `node --experimental-strip-types tools/site/build.mjs --check` | `api/openapi.yaml`, anything under `public/`, or `index.html` differs from what the generators would write |
| Versions | `node tools/version/check.js` | `station.json`, `CHANGELOG.md`, any `package.json`, the OpenAPI document, the Apple app's `MARKETING_VERSION` or the server disagree on the version |
| Dev logins | `node tools/logins/check.js` | A default in `.env.example`, the server config or the seed script is missing from [Development logins and defaults](dev-logins.md) |
| Typecheck | `pnpm -r typecheck` | TypeScript errors in any package |
| Lint | `node tools/lint/check.js` | `debugger`, stray `console.log`, `TODO`, focused tests, trailing whitespace, or a raw colour in the app instead of a token |
| Tests | `pnpm -r test` | Core unit tests, the server end-to-end test (including the route-contract test), or the CLI and MCP tests fail |

## Browser checks

`make e2e` builds nothing; run `make build` first. It starts the built server on a free port with an empty data directory, seeds it, generates test audio with ffmpeg and drives Chrome through sign-in, upload, versioning, playback with pitch shift, notes, the visualizer, sharing, a guest listening on a phone, notifications, search and offline launch. At 1440 × 900 and 390 × 844, in dark and light, it also checks: no horizontal page overflow, icon-only controls are circles, every interactive element has a hit area of at least 30 px, the narrow dock holds exactly two buttons, and reduced motion leaves nothing animating.

Chrome comes from `$SCAPE_CHROME`, then Playwright's bundled Chromium (`npx playwright install chromium`), then `/usr/bin/google-chrome`.

`make shots` runs the same flow and rewrites `docs/screenshot.png` and `docs/screenshots/`. Retake them whenever the interface changes.

## By hand, before a release

Automated checks don't cover these:

- Record a take in Studio with a real microphone and confirm it lines up with playback.
- Run a real stem separation on a server with Demucs and internet access for the first model download.
- Install the iOS, Android and macOS builds on devices; lock the screen during playback.
- Tab through Home, a project, a track, Settings and the share page with only the keyboard; check focus is always visible.
- VoiceOver on Safari and TalkBack on Android across the same pages.
