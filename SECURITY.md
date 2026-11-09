# Security

Scape stores unreleased music, so we treat every vulnerability report as urgent.

## Report a vulnerability

Email **contact@station.center** with "Scape security" in the subject. Include the version (`station.json` or `GET /api/info`), what you found, steps to reproduce, and the impact you expect. Please don't open a public issue or pull request for a vulnerability.

We acknowledge within 3 working days, agree a fix date with you, and credit you in the changelog unless you ask us not to.

## Supported versions

| Version | Supported |
|---|---|
| 1.0.x | Yes |

## In scope

- The server (`apps/server`), the client (`apps/web`), the CLI and MCP server (`apps/cli`), the native shells and the Docker images.
- Access control: reading or changing another account's projects, versions, notes, share links or audio.
- Share links: bypassing passwords, expiry, play limits or disabled downloads.
- Encryption at rest and on the device.

Out of scope: denial of service by volume against a self-hosted instance, issues that need an already-compromised server or device, and findings in dependencies with no path to exploit in Scape.

## For operators

Scape is self-hosted; the operator controls the master key, TLS and backups. Read [Self-hosting](docs/guides/self-hosting.md), especially the master-key and reverse-proxy sections, and change every default listed in [Development logins and defaults](docs/guides/dev-logins.md).

FiftyTwo Software, Inc.
