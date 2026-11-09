# 002 · Station 1.2.1 conformance

Status: ACTIVE · Owner: aidenlive · Opened 2026-11-09

## Objective

Make Scape conform to Station 1.2.1 and its delivery checklist: every 52 repository follows the protocol.

## Completed

- Manifest, project folder, root files, five-section README, archives.
- HTTP contract as data in `packages/core/src/routes.ts`; generated `api/openapi.yaml`; server test that the contract and live routes agree.
- Neue 2.0.0 pinned with checksum; Scape brand as overrides; generated tokens with contrast checks; app moved to tokens, raw colours removed.
- Guides, decision records 0001–0011, dev logins with check, seeded accounts.
- Checks: lockfile, version, lint, logins. Browser checks and screenshots.
- `scape` CLI and MCP server.

## Active

- Site generator, Makefile, CI, release output.

## Blockers

None.

## Decisions

- Organization `aidenlive` (current owner); moving to a 52 organization is open.
- Tier open; role `music-workspace`; landing `station.center/modules/scape`; sponsor slot open.
- Status `draft` until native apps build and pass on devices.
- ADRs 0007–0011.

## Files changed

See the pull request for branch `station-1.2.1`.

## Verification

Recorded when the job closes.

## Next actions

Finish the site, run `make validate`, `make e2e`, `make dist` and a fresh-checkout test, then merge and tag `v1.0.0`.
