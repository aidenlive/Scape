# Scape

The self-hosted home for unreleased music: upload, version, listen, annotate, separate stems and share privately, for musicians and the people they make music with.

![Scape: the Home screen with a project, recent tracks, the player and listening activity](docs/screenshot.png)

## Start

Requirements: Node.js 22.13+, pnpm 10, and ffmpeg on `PATH`.

```sh
make setup && make seed
make dev
```

Open <http://localhost:5173> and sign in as `admin@scape.station.center` with `demo-placeholder-password`. To run it as a server instead: `make build && make up`, then open <http://localhost:8080>. With Docker: `docker compose -f docker/docker-compose.yml up -d`.

## Layout

```
Scape/
├── README.md         this page
├── AGENTS.md         for an AI agent: what to read, run, and never do
├── ROADMAP.md        what is next, by version
├── CHANGELOG.md      what changed, by version
├── LICENSE           AGPL-3.0-or-later, © FiftyTwo Software, Inc.
├── SECURITY.md       how to report a vulnerability
├── CONTRIBUTORS.md   who, and how to join
├── station.json      the Station manifest
├── index.html        the resource page: run, read, see, get the source (generated)
├── Makefile          setup · dev · build · test · validate · up · down · seed · site · site-serve · dist · e2e · shots
├── .station/         the project's folder: STATUS.md and jobs/
├── .github/          CI, issue and pull request templates
├── .archives/        removal-safe/ (superseded files) and audit-reports/
├── api/              openapi.yaml, generated from packages/core
├── apps/
│   ├── server/       Fastify API, encrypted blob store, sync, sharing, analytics, stems, export, seed
│   ├── web/          the React client used on every platform
│   ├── cli/          the scape command line and MCP server
│   ├── ios/          native SwiftUI app for iPhone and iPad (ScapeKit + Xcode project)
│   └── native/       Capacitor (Android) and Tauri (macOS) shells
├── packages/
│   └── core/         the schema package: models, route table, JSON schemas, audio utilities
├── design/           the pinned design system, Neue 2.0.0, kept as received
├── docs/             README, architecture, guides/, decisions/ (ADRs), screenshots
├── docker/           Dockerfile, Dockerfile.stems, docker-compose.yml
├── public/           the static public surface: landing, design kit, system graph, docs, llm.txt
├── tests/            e2e/: browser checks against a fresh server
└── tools/            generators (site, design, openapi) and checks (lint, lockfile, version, logins)
```

## Links

- [Documentation overview](docs/README.md) · [Architecture](docs/architecture.md) · [Decisions](docs/decisions/)
- Guides: [Local development](docs/guides/local-development.md) · [Self-hosting](docs/guides/self-hosting.md) · [Platforms](docs/guides/platforms.md) · [Development logins and defaults](docs/guides/dev-logins.md) · [Quality checks](docs/guides/qa.md)
- Design system: [DESIGN.md](public/design/DESIGN.md) · [Design kit](public/design/index.html) · [Overrides](public/design/overrides.json)
- Agents: [CLI and MCP server](docs/guides/agents.md) · [llm.txt](public/llm.txt) · [HTTP API (OpenAPI)](api/openapi.yaml)
- Public site: [public/index.html](public/index.html) · [System graph](public/system/index.html) · [station.center/modules/scape](https://station.center/modules/scape)
- Project: [Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md) · [Contributors](CONTRIBUTORS.md)

## Sponsor

This sponsor slot is open. Sponsoring Scape puts your name, logo and one line here and on the landing page; write to contact@station.center.
