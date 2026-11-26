# Removal-safe archive

Files taken out of use, kept so nothing is lost. Each folder has a README saying why, what replaced it and whether restoring is safe.

| Folder | Archived | Why | Replaced by | Safe to restore |
|---|---|---|---|---|
| [readme-pre-station](readme-pre-station/) | 2026-11-09 | Did not follow Station's five-section README | `README.md`, `docs/README.md`, `docs/architecture.md` | No: it would break the README shape check |
| [contributing-md](contributing-md/) | 2026-11-09 | Station names `CONTRIBUTORS.md`, not `CONTRIBUTING.md` | `CONTRIBUTORS.md`, `AGENTS.md` | Yes, alongside `CONTRIBUTORS.md`, but it would repeat it |
| [capacitor-ios](capacitor-ios/) | 2026-11-26 | iOS became a native SwiftUI app | `apps/ios` | No: same bundle identifier; iOS config removed from Capacitor |
