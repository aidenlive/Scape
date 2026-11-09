# 0003. SQLite through node:sqlite, records as JSON documents

Status: Accepted · 2026-11-09

## Context

Self-hosters should run Scape with one process and one file of state, without a database server or native modules that need a compiler.

## Decision

Use Node's built-in `node:sqlite` (Node 22.13+). Store synced records in one `records` table as JSON with indexed scope columns (`tbl`, `owner_id`, `project_id`, `parent_id`, `rev`, `deleted_at`). Server-only data (users, sessions, blobs, plays, notifications) uses ordinary tables.

## Consequences

- No ORM and no native build step; backups are the database file plus the blob folder and `secret.key`.
- Adding a field to a record needs no migration; the sync layer whitelists writable fields per table.
- Queries inside record data use `json_extract`, which is fine at self-hosted scale but would need dedicated columns for very large libraries.
