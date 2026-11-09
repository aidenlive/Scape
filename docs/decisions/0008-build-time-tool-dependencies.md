# 0008. Build-time dependencies for the site, contract and browser checks

Status: Accepted · 2026-11-09

## Context

Station requires generated documentation, an OpenAPI document, a design kit and browser checks. Writing a YAML parser, a Markdown renderer and a browser driver by hand would be large and error-prone.

## Decision

Add three root development dependencies, none shipped to users:

| Package | License | Used by |
|---|---|---|
| `yaml` | ISC | Reading the pinned `DESIGN.md`; writing `api/openapi.yaml` |
| `marked` | MIT | Rendering `docs/` and the root Markdown files to `public/docs/` |
| `playwright` | Apache-2.0 | `make e2e` and `make shots` |

## Consequences

- The built site has no runtime JavaScript dependency; these run only in `make site` and `make e2e`.
- Playwright's browsers are not downloaded on install; CI installs Chromium explicitly and local runs can use any Chrome via `$SCAPE_CHROME`.
