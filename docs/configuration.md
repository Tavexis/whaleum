# Configuration

Whaleum uses two configuration layers: **project** configuration inside the repository and
**user** configuration outside it. All configuration is JSON, validated with strict Zod
schemas, and unknown keys are rejected.

## File locations

| Layer   | Path                                                                             |
| ------- | -------------------------------------------------------------------------------- |
| Project | `<project-root>/.whaleum/config.json`                                            |
| User    | `$XDG_CONFIG_HOME/whaleum/config.json` (default `~/.config/whaleum/config.json`) |

The project configuration is created by `whaleum init`. The user configuration is optional;
it is read when present and is never created automatically except by commands that explicitly
write it.

## Data directory resolution

1. `$WHALEUM_DATA_DIR` environment variable (supports `~`).
2. `dataDir` in the user configuration.
3. `$XDG_DATA_HOME/whaleum` (default `~/.local/share/whaleum`).

Project data lives under `<dataDir>/projects/<projectId>/`.

## Project configuration

```json
{
  "schemaVersion": 1,
  "projectId": "09c68f6aa9fa7cfd",
  "name": "my-project",
  "excludes": [".git", ".whaleum", "node_modules", "dist", "..."],
  "indexing": {
    "maxFileSizeBytes": 5000000,
    "concurrency": 8,
    "followSymlinks": false
  },
  "automation": {
    "mode": "monitor",
    "approvedCommands": []
  },
  "statistics": {
    "windowSize": 30,
    "minimumSamples": 8,
    "baselineSafeguardSigma": 4
  },
  "monitoring": {
    "debounceMs": 500,
    "maxBatchSize": 500
  },
  "logging": {
    "level": "info"
  },
  "output": {
    "color": "auto"
  }
}
```

### Fields

| Field                               | Type                                | Default       | Meaning                                                                            |
| ----------------------------------- | ----------------------------------- | ------------- | ---------------------------------------------------------------------------------- |
| `schemaVersion`                     | `1`                                 | required      | Configuration schema version. Currently must be `1`.                               |
| `projectId`                         | 16-char lowercase hex               | required      | Deterministic project id `sha256(realpath(root))[0..16]`.                          |
| `name`                              | non-empty string                    | derived       | Display name; `--name` overrides; otherwise `package.json#name` or directory name. |
| `excludes`                          | string array                        | built-in list | Additional ignore patterns for scanning (see below).                               |
| `indexing.maxFileSizeBytes`         | integer 1..500000000                | `5000000`     | Files larger than this are skipped and reported.                                   |
| `indexing.concurrency`              | integer 1..64                       | `8`           | Parallel file reads/hashes during scanning.                                        |
| `indexing.followSymlinks`           | boolean                             | `false`       | Follow symlinks only when targets stay inside the project root.                    |
| `automation.mode`                   | `manual` \| `monitor` \| `advanced` | `monitor`     | Intended automation level. No monitor runs in the current release.                 |
| `automation.approvedCommands`       | string array                        | `[]`          | Reserved for future authorized checks; not executed today.                         |
| `statistics.windowSize`             | integer 3..10000                    | `30`          | Planned baseline window size.                                                      |
| `statistics.minimumSamples`         | integer 3..1000                     | `8`           | Planned minimum observations before detection; must not exceed `windowSize`.       |
| `statistics.baselineSafeguardSigma` | number 0..20                        | `4`           | Planned safeguard against extreme observations redefining a baseline.              |
| `monitoring.debounceMs`             | integer 0..60000                    | `500`         | Planned filesystem event debounce.                                                 |
| `monitoring.maxBatchSize`           | integer 1..100000                   | `500`         | Planned maximum event batch size.                                                  |
| `logging.level`                     | trace..silent                       | `info`        | File log level. `--verbose` forces debug diagnostics to stderr.                    |
| `output.color`                      | `auto` \| `always` \| `never`       | `auto`        | Stored color preference. CLI flag `--no-color` and `NO_COLOR` also apply.          |

### Notes

- `automation.mode` is stored configuration only. `status` and `doctor` explicitly report that
  no background monitor is active.
- `approvedCommands` is a reserved field; Whaleum never executes project commands in this
  release.
- `statistics` and `monitoring` values are validated and displayed but have no active consumer
  yet.

## Default excludes

```text
.git .hg .svn .whaleum node_modules bower_components vendor dist build out target coverage
.next .nuxt .svelte-kit .turbo .nx .cache .parcel-cache .venv venv env __pycache__
.pytest_cache .mypy_cache .ruff_cache .tox tmp temp logs *.log .DS_Store .idea .vscode
*.min.js *.map
```

Additionally, `.gitignore` and `.whaleumignore` patterns at the project root are always
applied, and `.git/` plus `.whaleum/` are always excluded regardless of configuration.

## User configuration

```json
{
  "dataDir": "/home/user/.local/share/whaleum"
}
```

Only `dataDir` is currently supported. Relative paths resolve against the working directory;
`~` is expanded.

## Commands

```
whaleum config show        # effective configuration and resolved paths
whaleum config validate    # validate the project configuration
whaleum config edit        # open in $VISUAL/$EDITOR, validate afterwards; creates a backup
whaleum config reset --yes # reset to defaults, preserving projectId and name; creates a backup
```

- `config edit` and `config reset` write a timestamped backup next to the configuration file
  (`config.json.backup-<timestamp>`).
- `config reset` refuses to run without `--yes`.
- Editing that produces invalid JSON or invalid values is reported as an error; the backup is
  retained so the previous configuration can be restored.
- `--json` is rejected for `config edit` because the editor is interactive.

## Environment variables

| Variable                | Effect                                           |
| ----------------------- | ------------------------------------------------ |
| `WHALEUM_DATA_DIR`      | Overrides the data directory.                    |
| `XDG_CONFIG_HOME`       | Base directory for user configuration.           |
| `XDG_DATA_HOME`         | Base directory for data when no override is set. |
| `VISUAL`, `EDITOR`      | Editor used by `config edit` (`VISUAL` wins).    |
| `NO_COLOR`, `TERM=dumb` | Disable color when color is `auto`.              |

## Validation rules

- Strict schemas: unknown keys cause a `CONFIG_INVALID` error describing each issue path.
- `statistics.minimumSamples` must not exceed `statistics.windowSize`.
- Exclude patterns must not contain null bytes.
- Invalid configuration is never silently merged or repaired; use `config edit` or
  `config reset`.

## Changing configuration manually

Edit `.whaleum/config.json`, then run `whaleum config validate` and `whaleum doctor`. Do not
change `schemaVersion` manually; future versions will require migrations.
