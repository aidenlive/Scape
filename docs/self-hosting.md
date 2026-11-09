# Self-hosting Scape

Scape is a single Node.js process. It stores records in SQLite, audio in an encrypted blob folder, and serves both the API (`/api/*`) and the web app from one port.

## Requirements

- Node.js **22.13 or newer** (Scape uses the built-in `node:sqlite` module — no native add-ons).
- `ffmpeg` and `ffprobe` (strongly recommended). They provide server-side format detection, waveforms, lossless FLAC playback copies for formats some devices can't decode (AIFF, ALAC, WavPack, …) and the optional Opus "high" rendition. Without them uploads still work: the client analyses audio in the browser, but files a device cannot decode cannot be played there.
- Optional: Python 3 with Demucs for stem separation — see [Stems](#stems).

## Install

### From source

```sh
git clone https://github.com/aidenlive/Scape.git scape && cd scape
pnpm i
pnpm build
SCAPE_DATA_DIR=/var/lib/scape pnpm start
```

### Docker

```sh
docker build -f docker/Dockerfile -t scape .
docker run -d --name scape -p 8080:8080 -v scape-data:/data scape
# or
docker compose -f docker/docker-compose.yml up -d
```

The image runs as an unprivileged user (uid 10001), includes ffmpeg, stores everything in `/data`, and has a health check on `/api/health`.

The first account registered becomes the administrator, regardless of the registration mode.

## Configuration

All configuration is through environment variables (read in `apps/server/src/config.ts`).

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` (or `SCAPE_PORT`) | `8080` | Listen port. `PORT` wins if both are set. |
| `SCAPE_HOST` | `0.0.0.0` | Listen address. Use `127.0.0.1` behind a local reverse proxy. |
| `SCAPE_DATA_DIR` | `./data` | Database, encrypted blobs, temp files and the generated master key. |
| `SCAPE_SECRET` | *(generated)* | 64 hex characters (32 bytes): the master key. If unset, one is generated into `<data>/secret.key` (mode 0600). |
| `SCAPE_REGISTRATION` | `open` | `open`, `invite` (requires an admin-issued invite code, or a pending project invitation for that email) or `closed`. |
| `SCAPE_MAX_UPLOAD_MB` | `4096` | Maximum size of a single audio upload. Images are capped at 25 MB. |
| `SCAPE_FFMPEG` | `ffmpeg` | Path to ffmpeg. |
| `SCAPE_FFPROBE` | `ffprobe` | Path to ffprobe. |
| `SCAPE_STEMS` | `auto` | `off` disables stem separation; anything else enables it when Demucs is importable. |
| `SCAPE_STEMS_PYTHON` | `python3` | Python interpreter that has `demucs` and `torch` installed. |
| `SCAPE_STEMS_DEVICE` | `cpu` | Passed to Demucs `-d` (`cpu`, `cuda`, `mps`). |
| `SCAPE_STEMS_CONCURRENCY` | `1` | Simultaneous separation jobs. Each uses several GB of RAM. |
| `SCAPE_WEB_DIR` | *(auto)* | Directory with the built web app. Auto-detects `../web/dist`, `apps/web/dist` or `./web` relative to the working directory. |
| `SCAPE_CORS_ORIGINS` | Capacitor/Tauri origins | Comma-separated origins allowed to call the API cross-origin. The default covers the native apps (`capacitor://localhost`, `http(s)://localhost`, `tauri://localhost`, `http(s)://tauri.localhost`). Add your own if you host the web app on a different origin. |
| `SCAPE_SESSION_DAYS` | `90` | Sign-in session lifetime. |
| `SCAPE_TRUST_PROXY` | `false` | Set `true` behind a reverse proxy so rate limiting sees real client IPs. |
| `SCAPE_LOG_LEVEL` | `info` | `fatal`, `error`, `warn`, `info`, `debug`, `trace`. |
| `SCAPE_PUBLIC_URL` | — | Parsed but currently unused; reserved for absolute links in future emails. |

## The master key — read this

Every audio file and image is encrypted with its own random key, and each of those keys is encrypted with the **master key**. The master key is either `SCAPE_SECRET` or `<data>/secret.key`.

**If you lose the master key, every stored file is unrecoverable.** There is no reset. Back it up somewhere other than the data volume (a password manager is ideal). If you move to `SCAPE_SECRET`, copy the exact hex from `secret.key`.

The key is not rotated automatically. Do not change `SCAPE_SECRET` on an existing installation.

## Reverse proxy

Terminate TLS in front of Scape. Two things matter:

1. Large request bodies: uploads are sent in 8 MB parts; allow at least 16 MB per request (images use a single request up to 25 MB, so 32 MB is a comfortable limit).
2. `/api/events` is a long-lived Server-Sent Events stream — disable buffering and use long timeouts for it.

### Caddy

```caddy
music.example.com {
	encode zstd gzip
	request_body {
		max_size 64MB
	}
	reverse_proxy 127.0.0.1:8080 {
		flush_interval -1
		transport http {
			read_timeout 0
		}
	}
}
```

### nginx

```nginx
server {
    listen 443 ssl http2;
    server_name music.example.com;
    # ssl_certificate ...; ssl_certificate_key ...;

    client_max_body_size 64m;

    location /api/events {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 1h;
    }

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_request_buffering off;   # stream uploads straight through
        proxy_read_timeout 300s;       # ffmpeg processing on upload completion
    }
}
```

Set `SCAPE_TRUST_PROXY=true` when using a proxy.

## Backups

Everything is inside `SCAPE_DATA_DIR`:

| Path | Contents |
| --- | --- |
| `scape.db` (+ `scape.db-wal`, `scape.db-shm`) | Accounts, library, notes, share links, analytics |
| `blobs/` | Encrypted audio, renditions, stems and images |
| `secret.key` | The master key (unless you use `SCAPE_SECRET`) |
| `tmp/` | Scratch space — not needed in backups |

The database runs in WAL mode. For a consistent copy while running, use SQLite's online backup:

```sh
sqlite3 /var/lib/scape/scape.db ".backup '/backups/scape-$(date +%F).db'"
rsync -a /var/lib/scape/blobs/ /backups/blobs/
```

Back up the database first, then `blobs/` — blobs are immutable once written, so a later blob snapshot is always a superset of what the database references. Blob files are encrypted, so backups can go to untrusted storage; the master key must not.

## Maintenance

The server runs housekeeping every 6 hours: it purges trash older than each user's retention setting (30 days by default), removes uploads abandoned for 3 days, expired sessions and read notifications older than 90 days.

## Stems

Stem separation uses [Demucs](https://github.com/facebookresearch/demucs) (MIT), run as a subprocess on your server. Scape detects it at startup by running `SCAPE_STEMS_PYTHON -c "import demucs, torch"`; `/api/info` reports `features.stems`.

### With Docker

```sh
docker build -f docker/Dockerfile -t scape .
docker build -f docker/Dockerfile.stems -t ghcr.io/aidenlive/scape:stems .
docker run -d -p 8080:8080 -v scape-data:/data ghcr.io/aidenlive/scape:stems
# or: docker compose -f docker/docker-compose.yml build scape && \
#     docker compose -f docker/docker-compose.yml --profile stems up -d scape-stems
```

### Manually

```sh
python3 -m venv /opt/demucs
/opt/demucs/bin/pip install --index-url https://download.pytorch.org/whl/cpu torch torchaudio
/opt/demucs/bin/pip install demucs soundfile
SCAPE_STEMS_PYTHON=/opt/demucs/bin/python pnpm start
```

For NVIDIA GPUs install the CUDA build of PyTorch instead and set `SCAPE_STEMS_DEVICE=cuda`; on Apple Silicon use `mps`.

Models available in the app: `htdemucs` (default, 4 stems), `htdemucs_ft` (fine-tuned, slower, better), `htdemucs_6s` (adds guitar and piano), `mdx_extra`. Two-stem mode (e.g. vocals / instrumental) is supported. Weights download on first use (into the Torch cache; `/data/.cache` in the stems image). Expect roughly real-time to several times real-time on a modern CPU, and 3–7 GB of RAM per job.

Stems are stored as encrypted FLAC alongside the version they came from, with their own waveforms, and can be downloaded or played as a mix.

## Upgrades

Database migrations run automatically at start. Stop the server, back up, replace the code or image, start it again.
