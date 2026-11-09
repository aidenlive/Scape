# 0006. Demucs for AI stem separation

Status: Accepted · 2026-11-09

## Context

Stem separation is expected, but hosted separation services would send unreleased audio to a third party and create a lock-in the brief forbids.

## Decision

Run Demucs (MIT) on the Scape server as a queued job: the server decrypts the version, invokes `python -m demucs` with the chosen model, stores each stem as an encrypted FLAC blob with its own waveform, and notifies the owner. The worker is enabled only when Python can import Demucs and torch (`SCAPE_STEMS`).

## Consequences

- Audio never leaves the server.
- Separation is CPU-heavy (minutes per track on CPU); `SCAPE_STEMS_DEVICE` can use a GPU.
- Model weights download on first use, so the server needs outbound internet once per model; `Dockerfile.stems` caches them under `/data/.cache`.
