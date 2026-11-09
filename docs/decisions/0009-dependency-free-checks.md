# 0009. Dependency-free lint and repository checks

Status: Accepted · 2026-11-09

## Context

`make validate` needs lint, lockfile, version and dev-login checks. ESLint and its plugins would add a large, frequently changing dependency tree for rules TypeScript already covers.

## Decision

Write each check as a small Node script in `tools/` with no dependencies: `lint` (debugger, console.log, TODO markers, focused tests, whitespace, raw colours in the app), `lockfile` (cross-platform binaries present, no wholesale regeneration), `version` (one version everywhere) and `logins` (every development default documented). Type errors are left to `tsc`.

## Consequences

- Checks are fast and readable, and their rules are specific to Scape and Station.
- Style rules beyond these (import order, formatting) are not enforced.
