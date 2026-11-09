# 000 · Initial assessment

Date: 2026-11-09 · Scope: the repository at `main` after PR #1 · Standard: Station 1.2.1 and its delivery checklist

## Brief

Assess Scape 1.0.0 against Station 1.2.1 before conformance work.

## Findings

| Checklist section | State |
|---|---|
| 1 Root files | README, LICENSE, `.github/` (CI only), `docs/`, `docker/`, `apps/`, `packages/` present. Missing: AGENTS, ROADMAP, CHANGELOG, SECURITY, CONTRIBUTORS, `station.json`, `.station/`, `public/`, root `index.html`, Makefile, `api/openapi.yaml` |
| 2 Manifest | No `station.json` |
| 3 README | Seven sections in the wrong shape; no screenshot |
| 4 `.station/` | Absent |
| 5 Docs | `architecture.md`, `self-hosting.md`, `platforms.md`; no `docs/README.md`, guides folder, dev-logins page, logins check or ADRs. No seeded accounts |
| 6 Public surface | Absent |
| 7 Root resource page | Absent |
| 8 Design | Hand-written tokens, no `DESIGN.md`, raw colours in components |
| 9 Quality gates | Typecheck and tests exist; no lint, lockfile, design, site or logins checks; browser checks only outside the repository |
| 10 Archive and audit | Absent |
| 11 Release | No tag, no `make dist`, packages named `@scape/*` against §13 |

## Not assessed

Native builds (no SDKs in the environment).
