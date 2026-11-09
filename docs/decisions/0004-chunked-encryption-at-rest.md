# 0004. Chunked AES-256-GCM encryption at rest

Status: Accepted · 2026-11-09

## Context

Unreleased music is the most sensitive thing a musician owns. Audio must be encrypted on disk, yet playback needs byte-range access for seeking.

## Decision

Give every blob its own random 256-bit key, wrapped with the server's master key. Encrypt content in 256 KiB chunks with AES-256-GCM; the nonce is an 8-byte per-blob prefix plus the chunk index, and the authenticated data binds each chunk to its blob id and position. A Range request decrypts only the chunks it covers. On devices, offline audio is encrypted with a non-extractable WebCrypto key before it reaches IndexedDB.

## Consequences

- Copying the blob folder without the master key yields nothing playable; chunks cannot be swapped between files.
- Losing `secret.key` (or `SCAPE_SECRET`) loses every file; the self-hosting guide says to back it up.
- ffmpeg and Demucs need plaintext, so the server decrypts to a temporary file and deletes it after.
