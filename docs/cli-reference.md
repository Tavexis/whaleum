# CLI Reference

Whaleum uses Commander.js with a consistent command hierarchy. Global conventions:

- Results go to **stdout**; diagnostics go to **stderr**.
- `--json` emits a machine-readable envelope on stdout (success) or stderr (failure).
- `--no-color` disables ANSI colors; colors are auto-disabled when output is not a TTY,
  `NO_COLOR` is set, or `TERM=dumb`.
- `--verbose` writes debug logs to stderr; other logs go to the project log file.
- `--root <path>` selects a project directory or any directory inside it; otherwise the current
  directory is used and Whaleum walks upward to find `.whaleum/config.json`.
- `whaleum` with no arguments prints help.

**Only implemented commands are registered.** Commands for unimplemented systems are not
listed by `--help` and do not exist. See [limitations.md](limitations.md).

## JSON envelope

Success:

```json
{
  "ok": true,
  "command": "inspect",
  "version": "0.1.0",
  "timestamp": "2026-12-09T12:00:00.000Z",
  "durationMs": 12.4,
  "data": {}
}
```

Failure (written to stderr, non-zero exit code):

```json
{
  "ok": false,
  "command": "init",
  "version": "0.1.0",
  "timestamp": "2026-12-09T12:00:00.000Z",
  "durationMs": 3.8,
  "error": {
    "code": "ALREADY_INITIALIZED",
    "message": "Whaleum is already initialized in '...'.",
    "details": { "configPath": "..." },
    "hint": "Use 'whaleum inspect' or edit the existing configuration instead."
  }
}
```

## Exit codes

| Code | Meaning                                           |
| ---- | ------------------------------------------------- |
| 0    | Success                                           |
| 1    | General failure; `doctor` found blocking problems |
| 2    | Usage error (unknown command, invalid option)     |
| 3    | Configuration error                               |
| 4    | Database error                                    |
| 5    | Project not initialized, or already initialized   |
| 6    | Git error                                         |
| 7    | I/O error                                         |
| 8    | Validation error / unsupported operation          |
| 9    | Internal error                                    |

EPIPE on stdout/stderr exits quietly with 0, so `whaleum inspect | head` is safe.

## `whaleum init`

Initialize Whaleum in a project: writes `.whaleum/config.json`, creates and migrates the
SQLite database, probes Git, and performs the initial inventory scan (hashing files, recording
an indexing job and events).

```
whaleum init [--name <name>] [--root <path>] [--json] [--no-color] [--verbose]
```

- Refuses to run twice in the same project (exit code 5).
- Rolls back generated configuration if initialization fails.
- Derives the display name from `--name`, then `package.json#name`, then the directory name.

## `whaleum inspect`

Show the project structure and inventory: counts by kind/language, manifests, source/test/docs
directories, workspace packages, package managers, build systems, frameworks and evidence, and
explicit analysis status (inventory complete; symbols not implemented).

```
whaleum inspect [--root <path>] [--json] [--no-color] [--verbose]
```

## `whaleum status`

Show index state: project paths, database size/schema/integrity, inventory totals, latest
indexing job, recent events, Git state, configured automation mode (with an explicit
"inactive" marker), and warnings. Build/test/anomaly fields report "not recorded" or
"not implemented" rather than estimates.

```
whaleum status [--root <path>] [--json] [--no-color] [--verbose]
```

## `whaleum doctor`

Diagnose the environment and project metadata: Node.js version, platform, Git availability,
SQLite runtime, project/user configuration validity, ignore-rule syntax, directory
accessibility, database integrity and schema version, parser availability, and automation
status. Exits with code 1 if any check fails.

```
whaleum doctor [--root <path>] [--json] [--no-color] [--verbose]
```

## `whaleum config`

### `config show`

Show effective project and user configuration, resolved paths and defaults.

```
whaleum config show [--root <path>] [--json] [--no-color] [--verbose]
```

### `config validate`

Validate the project configuration against the schema and semantic rules.

```
whaleum config validate [--root <path>] [--json] [--no-color] [--verbose]
```

### `config edit`

Open the project configuration in `$VISUAL` or `$EDITOR`, then validate it. A timestamped
backup is created before editing. Not available with `--json`.

```
whaleum config edit [--root <path>] [--no-color] [--verbose]
```

### `config reset`

Reset the project configuration to defaults, preserving `projectId` and `name`. Creates a
timestamped backup. Requires `--yes`.

```
whaleum config reset --yes [--root <path>] [--json] [--no-color] [--verbose]
```

## `whaleum version`

Print Whaleum, Node.js, platform and SQLite runtime information.

```
whaleum version [--json] [--no-color]
```

## `whaleum map`

Show project structure, language breakdown, and genome index summary: file counts by kind,
source/test/docs directories, manifests, package managers, build systems, frameworks, and
per-language parse status with symbol and dependency counts.

```
whaleum map [--root <path>] [--json] [--no-color] [--verbose]
```

## `whaleum symbols`

Show project symbol index summary and language breakdown: total symbols, total dependencies,
parsed/unsupported/failed file counts, and per-language symbol and dependency counts.

```
whaleum symbols [--root <path>] [--json] [--no-color] [--verbose]
```

## `whaleum dependencies`

Show project dependency graph summary and language breakdown: total dependencies, total
symbols, parsed/unsupported/failed file counts, and per-language symbol and dependency counts.

```
whaleum dependencies [--root <path>] [--json] [--no-color] [--verbose]
```

## `whaleum index`

Incrementally update the genome index: parses changed files based on content hashes,
retries previously failed parses, cleans removed files, and updates symbol/dependency
tables. Reports per-language counts of parsed/unchanged/unsupported/failed files.

```
whaleum index [--root <path>] [--json] [--no-color] [--verbose]
```

## `whaleum reindex`

Fully rebuild the genome index from scratch: clears all symbols, dependencies, and parse
state, then reparses every source/test file. Useful after parser upgrades or to recover
from corruption.

```
whaleum reindex [--root <path>] [--json] [--no-color] [--verbose]
```

## `whaleum ui` (standalone)

Launch the interactive terminal UI (TUI) with a sidebar for command navigation and a main pane for command output. The TUI is provided as a standalone entry point because it requires a proper TTY and has optional dependencies.

```
npx tsx src/cli/tui-standalone.tsx [--root <path>]
```

Or build and run directly:
```
pnpm build:tui
node dist/tui.js --root <path>
```

Requires a proper terminal (TTY) for interactive input. Does not work in pipes or non-interactive environments.

## Help and version flags

```
whaleum --help
whaleum --version
whaleum help <command>
```

## Not implemented (deliberately absent)

The following command families from the product specification are **not registered** because
their systems are not implemented: `impact`, `cycles`, `coupling`, `affected-tests`,
`learn`, `metrics`, `baseline`, `anomalies`, `trends`, `rules`, `compare`, `experiment`,
`profile`, `benchmark`, `optimize`, `performance`, `complexity`, `duplication`, `history`,
`timeline`, `monitor`, `automation`, `ui`, `dashboard`.
