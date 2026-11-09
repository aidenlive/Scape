# 002 · Station 1.2.1 conformance

Status: DONE · Owner: aidenlive · Opened 2026-11-09

## Objective

Make Scape conform to Station 1.2.1 and its delivery checklist: every 52 repository follows the protocol.

## Completed

- Manifest, project folder, root files, five-section README, archives.
- HTTP contract as data in `packages/core/src/routes.ts`; generated `api/openapi.yaml`; server test that the contract and live routes agree.
- Neue 2.0.0 pinned with checksum; Scape brand as overrides; generated tokens with contrast checks; app moved to tokens, raw colours removed.
- Guides, decision records 0001–0011, dev logins with check, seeded accounts.
- Checks: lockfile, version, lint, logins. Browser checks and screenshots.
- `scape` CLI and MCP server.
- Site generator (`tools/site/build.mjs`): landing regions, docs with API page, design kit, system graph, `llm.txt`, root `index.html`; all relative, self-hosted fonts, drift-checked.
- Makefile (validate in Station order, up/down, seed, site, site-serve, e2e, shots, dist); CI runs `make validate`, the build and `make e2e`.
- Fixed during checks: self-referencing font aliases that unset the UI fonts; note markers, crumb links and note times below the 30px hit area.

## Active

Nothing.

## Blockers

None.

## Decisions

- Organization `aidenlive` (current owner); moving to a 52 organization is open.
- Tier open; role `music-workspace`; landing `station.center/modules/scape`; sponsor slot open.
- Status `draft` until native apps build and pass on devices.
- ADRs 0007–0011.

## Files changed

Branch `station-1.2.1`; summary in `.archives/audit-reports/002-station-conformance.md`.

## Verification

- `make validate`: green.
- `make build && make e2e`: all checks pass; screenshots retaken with `make shots`.
- Fresh checkout (tracked files from `git archive` into an empty directory, `pnpm install --frozen-lockfile`): `make validate`, `make build`, `make e2e` green.
- `make dist`: `dist/scape-1.0.0.zip` and `.sha256`.
- Not verifiable here: native builds, real Demucs separation, Docker build (see `.station/STATUS.md`).

## Next actions

Merge, tag `v1.0.0`. Then the open items in `.station/STATUS.md`.
