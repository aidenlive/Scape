# 0011. Package and image names follow the owning GitHub organization

Status: Accepted · 2026-11-09

## Context

Station §13 names packages `@<org>/<product>-<package>` and images `ghcr.io/<org>/<repository>`, where `<org>` owns the repository. The packages were named `@scape/*`.

## Decision

Rename to `@aidenlive/scape-core`, `-server`, `-web`, `-native` and `-cli`, and the image to `ghcr.io/aidenlive/scape`, matching the repository's current owner.

## Consequences

- If the repository moves to a 52 organization, the scope and image change with it (tracked in `.station/STATUS.md`).
