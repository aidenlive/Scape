# Development logins and defaults

Every account, password, secret, port and setting Scape uses out of the box, where each is set, and whether to change it before running Scape for real. `tools/logins/check.js` fails `make validate` when a default in the code or in `.env.example` is missing from this page.

## Seeded accounts

`pnpm --filter @aidenlive/scape-server seed` (or `make seed`) creates these in the current data directory. The command is idempotent and refuses to run with `NODE_ENV=production` unless given `--force`. No such mailboxes exist.

| Account | Password | Role | Set in | Production |
|---|---|---|---|---|
| `admin@scape.station.center` | `demo-placeholder-password` | Server administrator; owns the "Seed Sessions" project | `apps/server/src/seed.ts` | Never seed production. If you did, delete the account or change its password |
| `editor@scape.station.center` | `demo-placeholder-password` | Editor of "Seed Sessions" | `apps/server/src/seed.ts` | Same |
| `listener@scape.station.center` | `demo-placeholder-password` | Listener (viewer) of "Seed Sessions" | `apps/server/src/seed.ts` | Same |

Without the seed there are no accounts: the first person to register becomes the administrator.

## Secrets and keys

| Default | Value | Set in | Production |
|---|---|---|---|
| Master key | Generated on first start into `<data>/secret.key` (mode 0600), 32 random bytes as hex | `apps/server/src/config.ts`, or `SCAPE_SECRET` | Keep it, back it up, never commit it. Losing it makes every stored audio file unreadable |
| Signing key (stream URLs, share sessions, export links) | Derived from the master key with HMAC | `apps/server/src/crypto.ts` | Follows the master key |
| Session tokens | 32 random bytes per sign-in, stored hashed (SHA-256) | `apps/server/src/routes/auth.ts` | Nothing to set |
| Share link tokens | 12 random bytes per link | `apps/server/src/routes/shares.ts` | Nothing to set |
| Admin invite codes | 9 random bytes, created in Settings → Server admin | `apps/server/src/routes/auth.ts` | Nothing to set |
| Offline audio key (clients) | A non-extractable AES-GCM key generated per device and account | `apps/web/src/lib/db.ts` | Nothing to set |

## Ports and addresses

| Default | Value | Set in | Production |
|---|---|---|---|
| Server port | `8080` | `PORT`, or `SCAPE_PORT` | Any; usually behind a reverse proxy on 443 |
| Server bind address | `0.0.0.0` | `SCAPE_HOST` | `127.0.0.1` when a proxy on the same host fronts it |
| Vite dev server | `5173`, proxying `/api` to `http://localhost:8080` | `apps/web/vite.config.ts`, target from `SCAPE_API` | Development only |
| Container port | `8080` published as `8080` | `docker/docker-compose.yml` | Map to your proxy |

## Server environment

All read in `apps/server/src/config.ts`; `.env.example` lists them with their defaults.

| Variable | Default | Production |
|---|---|---|
| `SCAPE_DATA_DIR` | `./data` (relative to the working directory; `/data` in the container) | Point at durable, backed-up storage |
| `SCAPE_SECRET` | Unset: a key is generated into `<data>/secret.key` | Set from a secret store, or keep and back up the generated file |
| `SCAPE_REGISTRATION` | `open` (anyone may register; the first account is always allowed) | `invite` or `closed` for a private server |
| `PORT` / `SCAPE_PORT` | `8080` | As above |
| `SCAPE_HOST` | `0.0.0.0` | As above |
| `SCAPE_MAX_UPLOAD_MB` | `4096` | Lower if storage is tight |
| `SCAPE_FFMPEG` | `ffmpeg` (from `PATH`) | Path to ffmpeg if not on `PATH` |
| `SCAPE_FFPROBE` | `ffprobe` (from `PATH`) | Same |
| `SCAPE_STEMS` | `auto` (enabled when Python can import Demucs and torch); `off` disables | `off` on small servers |
| `SCAPE_STEMS_PYTHON` | `python3` (`/opt/demucs/bin/python` in the stems image) | The Python that has Demucs |
| `SCAPE_STEMS_DEVICE` | `cpu` | `cuda` with a GPU |
| `SCAPE_STEMS_CONCURRENCY` | `1` | Raise only with spare cores or GPUs |
| `SCAPE_WEB_DIR` | The built web app if found next to the server (`../web/dist`, `apps/web/dist` or `./web`); `/app/web` in the container | Leave as built |
| `SCAPE_CORS_ORIGINS` | `capacitor://localhost,http://localhost,https://localhost,tauri://localhost,http://tauri.localhost,https://tauri.localhost` (the native app shells) | Add any other origin that hosts the web app |
| `SCAPE_SESSION_DAYS` | `90` | Shorter for shared machines |
| `SCAPE_TRUST_PROXY` | `false` | `true` behind a reverse proxy, so rate limits see client IPs |
| `SCAPE_LOG_LEVEL` | `info` | `info` or `warn` |
| `NODE_ENV` | Unset | `production` (also makes the seed refuse to run) |

Built-in limits that are not configurable: login 20 attempts per 15 minutes per IP, registration 10 per hour, share-link password 10 per 10 minutes, uploads resumable for 3 days, images up to 25 MB.

## Build, test and native defaults

| Variable | Default | Set in | Production |
|---|---|---|---|
| `SCAPE_API` | `http://localhost:8080` | `apps/web/vite.config.ts` (dev proxy target) | Development only |
| `SCAPE_CAP_WEB_DIR` | `../web/dist` | `apps/native/capacitor.config.ts` | Leave as built |
| `SCAPE_CHROME` | Unset: Playwright's bundled Chromium | `tests/e2e/run.mjs` | Test only |
| Native app server address | Empty until the user enters it at sign-in; stored in app storage | `apps/web/src/lib/api.ts` | Each user enters their server |

## Command-line client

Read by `apps/cli/src/client.mjs`.

| Variable | Default | Production |
|---|---|---|
| `SCAPE_CONFIG` | `$XDG_CONFIG_HOME/scape/config.json`, else `~/.config/scape/config.json` (holds the server address and a session token) | Keep the file private to your user |
| `XDG_CONFIG_HOME` | `~/.config` | — |
| `SCAPE_SERVER` | Unset: the server saved by `scape login` | Set for scripts and CI |
| `SCAPE_PASSWORD` | Unset: `scape login` prompts for the password | Prefer the prompt or `SCAPE_TOKEN`; never put a password in shell history |
| `SCAPE_TOKEN` | Unset: the token saved by `scape login` | Use a dedicated account's token from a secret store |
