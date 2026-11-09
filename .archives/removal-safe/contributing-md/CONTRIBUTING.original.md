# Contributing to Scape

Thanks for helping build the home for music in progress.

## Setup

```sh
pnpm i
pnpm dev        # API on :8080, web on :5173
```

Install `ffmpeg` to run the server test suite.

## Before you open a pull request

```sh
pnpm typecheck
pnpm test
pnpm build
```

- Keep the domain model in `packages/core` — the server and every client import it, so shapes never drift.
- Every permission check belongs on the server. The client may mirror it for UI, never instead of it.
- New features work offline first: write locally, queue a sync op, let the server reconcile.
- No proprietary services or SDKs. New dependencies need an OSI-approved license compatible with AGPL-3.0.
- UI changes: test keyboard navigation, screen-reader labels, reduced motion, both themes and narrow widths.

## Commits

Small, focused commits with a clear subject line. Reference issues where relevant.

By contributing you agree that your contributions are licensed under the AGPL-3.0-or-later.
