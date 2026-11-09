# 0001. License Scape under AGPL-3.0-or-later

Status: Accepted · 2026-11-09

## Context

Scape is network software: most people use it through a server they or someone else runs, not by installing a binary. The brief requires an open-source, self-hostable product with no vendor lock-in.

## Decision

License every package in this repository under the GNU Affero General Public License, version 3 or later. The copyright holder is FiftyTwo Software, Inc.

## Consequences

- Anyone may self-host, modify and run Scape commercially.
- Anyone who offers a modified Scape over a network must publish their changes, so improvements flow back.
- Dependencies must be AGPL-compatible. Current runtime dependencies are MIT (Fastify, React, idb); Demucs is MIT; ffmpeg is invoked as a separate process.
