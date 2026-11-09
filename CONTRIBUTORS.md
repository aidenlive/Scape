# Contributors

## Who

| Name | Role |
|---|---|
| aidenlive | Maintainer |
| Claude (Anthropic) | Implementation, under the maintainer's direction |

## Join

1. Read [AGENTS.md](AGENTS.md) — its rules apply to people too — and [Local development](docs/guides/local-development.md).
2. Open an issue describing the change before large work, so the design can be agreed first.
3. Branch from `main`, keep commits small, and run `make validate` and `make e2e` before opening a pull request.
4. UI changes: check keyboard navigation, screen-reader labels, reduced motion, both themes and a 390 px width, and run `make shots`.
5. New dependencies need an AGPL-compatible licence and a decision record in `docs/decisions/`.

Contributions are licensed under AGPL-3.0-or-later, the same as the project. Add yourself to the table above in your first pull request.
