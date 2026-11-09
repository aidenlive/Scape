# Command line and MCP server

`scape` reads and manages a Scape library from a terminal, a script or an AI agent. It is `apps/cli`: plain Node.js (22.13 or later) with no dependencies, talking to a Scape server over its HTTP API ([api/openapi.yaml](../../api/openapi.yaml)). `scape mcp` serves the same operations to agents over the Model Context Protocol.

## Run it

From a checkout, after `pnpm install`:

```sh
node apps/cli/bin/scape.mjs help
pnpm --silent --filter @aidenlive/scape-cli run scape help   # same, through pnpm
```

To get a `scape` command on your `PATH`:

```sh
cd apps/cli && pnpm link --global
scape --version
```

## Sign in

```sh
scape login https://music.example.com you@example.com
```

The password comes from `SCAPE_PASSWORD` when it is set, otherwise from a hidden prompt. `login` saves `{ server, token, email }` to the config file with mode 0600. `logout` revokes the session on the server and deletes the file.

| Setting | Source, in order |
|---|---|
| Config file | `SCAPE_CONFIG`, else `$XDG_CONFIG_HOME/scape/config.json`, else `~/.config/scape/config.json` |
| Server | `SCAPE_SERVER`, else the config file |
| Token | `SCAPE_TOKEN`, else the config file |

A token is a session: it appears under Settings → Account → Signed-in devices as “scape-cli on <platform>”, where you can sign it out.

## Commands

Every command accepts `--json` for machine-readable output. Errors print the server’s message and exit with 1; usage errors exit with 2.

| Command | Does |
|---|---|
| `scape login <server> <email>` | Sign in and save the server address and token |
| `scape logout` | Sign out and delete the saved token |
| `scape whoami` | Show the signed-in account and server |
| `scape projects` | List projects, newest first |
| `scape tracks [projectId]` | List tracks in a project in track order, or across the library |
| `scape track <trackId>` | Show a track’s versions, formats and current version |
| `scape notes <trackId>` | List a track’s notes in song order |
| `scape note <trackId> <text> [--at m:ss] [--version id]` | Add a note at a time, on a version |
| `scape upload <file...> [--project id \| --new-project title]` | Upload audio with resumable 8 MiB parts. A file whose name matches a track (`Night Drive v2.wav` → “Night Drive”) becomes its next version and the current one |
| `scape share <project\|track\|collection> <id> [options]` | Create a share link and print its URL |
| `scape links` | List share links with URL, permissions and plays |
| `scape analytics [--project id \| --track id] [--days n]` | Plays, listeners, completion and per-track numbers. Your own plays are excluded |
| `scape export <projectId> [out.zip] [--all-versions] [--stems]` | Download a project as a ZIP of originals, notes and `scape.json` |
| `scape stems <versionId> [--model m] [--two-stems vocals]` | Queue stem separation; models are `htdemucs`, `htdemucs_ft`, `htdemucs_6s`, `mdx_extra` |
| `scape mcp` | Run the MCP server on stdio |
| `scape help`, `scape --version` | Usage and version |

`share` options: `--password p`, `--expires 7d` (or `12h`, `2w`, `YYYY-MM-DD`), `--downloads`, `--no-comments`, `--versions` (show every version), `--max-plays n`, `--title t`. Downloads are off unless `--downloads` is given; the other defaults come from the account’s sharing settings.

### Examples

```sh
scape upload "Night Drive v1.wav" "Glass Hours.aif" --new-project "Midnight EP"
scape tracks <projectId>
scape note <trackId> "Vocal is late into the chorus" --at 1:42
scape share project <projectId> --password hunter22 --expires 7d
scape projects --json | jq -r '.[].title'
```

## Connect an agent

`scape mcp` speaks MCP protocol version 2025-06-18 over stdio and uses the same server and token as the CLI. Run `scape login` once, or pass `SCAPE_SERVER` and `SCAPE_TOKEN` in the client config. The token is the `token` value in the config file `scape login` writes.

```json
{
  "mcpServers": {
    "scape": {
      "command": "node",
      "args": ["/absolute/path/to/scape/apps/cli/bin/scape.mjs", "mcp"],
      "env": {
        "SCAPE_SERVER": "http://localhost:8080",
        "SCAPE_TOKEN": "paste the token from scape login"
      }
    }
  }
}
```

### Tools

| Tool | Kind | Does |
|---|---|---|
| `list_projects` | read | Projects with artist, owner and track count |
| `list_tracks` | read | Tracks in a project, or across the library |
| `get_track` | read | Versions with audio format, the current version, note counts |
| `list_notes` | read | A track’s notes in song order |
| `add_note` | write | Add a note at a time and version |
| `create_share_link` | write | Create a share link with permissions; returns the URL |
| `list_share_links` | read | Share links with permissions and play counts |
| `get_analytics` | read | Listening analytics for the library, a project or a track |
| `export_project_url` | read | A signed ZIP download URL, valid for 30 minutes |

No tool deletes anything. Every tool acts with the signed-in user’s project permissions, so a listener’s token cannot add notes and a commenter’s cannot create share links.
