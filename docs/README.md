# Scape documentation

Scape is a self-hosted home for unreleased music: one Node server with an encrypted audio store, and one offline-first client that runs on the web, iOS, iPadOS, Android and macOS. Musicians upload, version, listen, annotate, separate stems and share privately; agents use the same library through a command line and an MCP server.

## You want to → read

| You want to | Read |
|---|---|
| Run Scape on your machine and change it | [Local development](guides/local-development.md) |
| Put Scape on a server for real use | [Self-hosting](guides/self-hosting.md) |
| Know every default account, port, secret and variable | [Development logins and defaults](guides/dev-logins.md) |
| Build the iOS, iPadOS, Android or macOS app | [Platforms](guides/platforms.md) |
| Drive Scape from a terminal or an AI agent | [Command line and MCP server](guides/agents.md) |
| Check a change before it ships | [Quality checks](guides/qa.md) |
| Understand sync, encryption, sharing and the contracts | [Architecture](architecture.md) |
| Call the HTTP API | [`api/openapi.yaml`](../api/openapi.yaml) |
| Change colours, type or spacing | [`public/design/overrides.json`](../public/design/overrides.json), then `make site` |
| Know why something is the way it is | [Decisions](decisions/) |

## One-minute start

Node 22.13+, pnpm 10 and ffmpeg on `PATH`:

```sh
make setup      # install dependencies
make seed       # three development accounts and a demo project
make dev        # server on :8080, web app on :5173
```

Open <http://localhost:5173> and sign in as `admin@scape.station.center` with `demo-placeholder-password`.
