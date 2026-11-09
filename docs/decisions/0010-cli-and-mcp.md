# 0010. A command line and an MCP server as agent surfaces

Status: Accepted · 2026-11-09

## Context

Station expects every product to expose agent surfaces, and musicians increasingly ask assistants to file notes, share mixes and check who listened.

## Decision

Ship `apps/cli`: a `scape` command with no runtime dependencies that uses the public HTTP API, and `scape mcp`, a hand-written Model Context Protocol server over stdio exposing nine tools (listing projects, tracks and notes, adding notes, creating and listing share links, analytics, export URLs). Write tools are annotated as such; nothing deletes.

## Consequences

- Agents get exactly the permissions of the signed-in account, through the same server checks as the apps.
- The MCP implementation must track protocol revisions by hand (currently `2025-06-18`).
