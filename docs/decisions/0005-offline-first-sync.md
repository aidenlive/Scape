# 0005. Offline-first sync with an outbox and revisions

Status: Accepted · 2026-11-09

## Context

Musicians work on planes, in studios with no signal and on phones. The library must be usable and editable offline and converge when a connection returns, including for collaborators.

## Decision

Clients keep every visible record in IndexedDB and write locally first, appending an operation with a client-generated id to an outbox. `POST /api/sync/push` applies operations idempotently with record-level last-writer-wins and per-table permission checks. Every server write takes a global monotonically increasing `rev`; `GET /api/sync/pull?since=` returns what changed. A server-sent event stream tells clients to pull. `GET /api/sync/ids` lets a client drop records it can no longer see.

## Consequences

- Every screen reads from local data, so navigation is instant and works offline.
- Conflicts resolve per record, not per field; concurrent edits to different fields of one record keep the later write.
- New project members get their history by bumping the project's revisions when they join.
