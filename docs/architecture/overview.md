# Architecture Overview

Whaleum is a local-first, deterministic developer intelligence environment. It observes a
software project, stores structural and historical knowledge in a local SQLite database, and
answers engineering questions with evidence rather than generated suggestions.

Whaleum contains no AI. There are no language models, embeddings, vector stores, chatbots or
external inference services, and no mandatory network access.

## Design principles

1. **Structural understanding first.** Files, symbols, dependencies and measurements before
   any analysis.
2. **Deterministic computation.** Parsing, graph traversal and statistics produce reproducible
   results.
3. **Evidence with every result.** Findings carry their inputs, method and limitations.
4. **Honest capability reporting.** Complete, partial and unsupported analysis are labelled.
5. **Local ownership.** Project data stays on the developer's machine.
6. **Developer control.** No silent source modification, no unauthorized command execution.
7. **Modular boundaries.** Systems own their data and expose typed interfaces.

## System map

The specification defines eight systems. This table records their implementation status in
the current release.

| #   | System                            | Responsibility                                              | Current status                                        |
| --- | --------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------- |
| 1   | Project Genome                    | Structural representation: files, languages, symbols, graph | Inventory pipeline implemented; symbols/graph planned |
| 2   | Change Impact Engine              | Dependents, affected tests, impact scoring                  | Not implemented                                       |
| 3   | Adaptive Intelligence Engine      | Historical metrics, baselines, anomalies, rules             | Not implemented                                       |
| 4   | Experiment Engine                 | Isolated worktree experiments and comparison                | Not implemented                                       |
| 5   | Optimization and Profiling Engine | Complexity, duplication, profiling, benchmarks              | Not implemented                                       |
| 6   | Development Flight Recorder       | Persistent event and history records                        | Scan events recorded; broader history planned         |
| 7   | Automation and Monitoring Engine  | File monitoring, authorized checks, scheduling              | Configuration schema only                             |
| 8   | Interactive Terminal Environment  | Ink TUI dashboard                                           | Not implemented                                       |

Unimplemented systems have **no registered CLI commands**. This is intentional: a command that
cannot produce real output must not exist.

## Repository layout

```
src/
  cli/
    index.ts          entry point, program construction, signal/EPIPE handling
    common.ts         shared options, output creation, command runner
    commands/         init, inspect, status, doctor, config, version
    output/           human rendering and JSON envelopes
  services/           orchestration between CLI and core
    init-service.ts
    inspect-service.ts
    status-service.ts
    doctor-service.ts
    config-service.ts
    project-context.ts
  core/
    configuration/    Zod schemas, path resolution, load/save/backup
    genome/           walker, classifier, languages, discovery, scanner
    git/              Git probe adapter (execFile, no shell strings)
    logging/          Pino logger construction
  database/
    connection.ts     node:sqlite wrapper (transactions, integrity, pragmas)
    migrator.ts       checksummed, ordered migrations
    migrations/       versioned schema definitions
    repositories/     projects, files, events, indexing jobs
  shared/             errors, constants, result envelopes, utils
tests/
  unit/               pure logic tests
  integration/        built-CLI tests
docs/                 architecture and user documentation
```

## Dependency rules

- `cli` → `services` → `core` / `database` → `shared`.
- `core` must not import `cli` or database repositories directly where avoidable; parsing and
  discovery stay independent of SQLite. The scanner is the orchestration layer that combines
  walker, discovery and repositories.
- Database access goes through repositories; services never build SQL.
- Business logic never formats terminal output; renderers receive typed result objects.
- Integrations (Git today; parsers, test runners, profilers later) sit behind adapters.
- No circular module dependencies; shared utilities have no upward imports.
- Configuration is validated at the boundary (Zod) before use.

## Request flow

Example: `whaleum init`

1. Commander parses options and dispatches to `init` action.
2. `runCommand` creates an output context and starts a timer.
3. `initializeProject` resolves the real project root, refuses double initialization, reads
   user configuration, computes the deterministic project id and writes `.whaleum/config.json`
   atomically.
4. The SQLite database is created, pragmas applied and migrations run.
5. The Git probe collects branch/commit if available.
6. The scanner walks the tree with ignore rules and limits, hashes file contents, classifies
   files, persists the inventory, discovers project metadata and records an indexing job and
   events.
7. On failure, generated configuration is removed so init can be retried.
8. The renderer prints a human summary or a JSON envelope; the process exits with a typed code.

## Storage model

- Project configuration: `<root>/.whaleum/config.json` (tracked or ignored by the user).
- User configuration: `$XDG_CONFIG_HOME/whaleum/config.json` (default `~/.config/whaleum/config.json`).
- Data directory: `$WHALEUM_DATA_DIR`, else user `dataDir`, else `$XDG_DATA_HOME/whaleum`
  (default `~/.local/share/whaleum`).
- Database: `<dataDir>/projects/<projectId>/whaleum.db`, with `projectId` derived as
  `sha256(realpath(root)).slice(0, 16)`.
- Logs: `<dataDir>/projects/<projectId>/whaleum.log` (Pino, debug/verbose).

Generated data never lives inside the repository by default, and scanning excludes the
metadata directory and the data directory if it is inside the project.

## Error model

- All expected failures use typed `WhaleumError` subclasses with an error code and exit code.
- CLI output is either a human report (stdout) or a JSON envelope; diagnostics go to stderr.
- JSON envelopes include `ok`, `command`, `version`, `timestamp`, `durationMs`, and either
  `data` or `error { code, message, details?, hint? }`.
- Exit codes: 0 success, 1 general/doctor failure, 2 usage, 3 configuration, 4 database,
  5 not initialized/already initialized, 6 Git, 7 I/O, 8 validation/unsupported, 9 internal.
- EPIPE on stdout/stderr terminates quietly with success, so piping to `head` is safe.

## Testing strategy

- Unit tests for schemas, migrations, classification, language registry and walker safety.
- Integration tests that spawn the built `dist/cli.js` against temporary fixtures, asserting
  exit codes, JSON envelopes and database state.
- `pnpm test` builds first via `pretest` so tests always exercise the shipped artifact.

## Roadmap alignment

| Phase | Scope                                                         | Status   |
| ----- | ------------------------------------------------------------- | -------- |
| 0     | Foundation, architecture, tooling                             | Complete |
| 1     | CLI, configuration, SQLite, init/inspect/doctor               | Complete |
| 2     | Project Genome: parsers, symbols, graph, incremental indexing | Next     |
| 3     | Change Impact Engine                                          | Planned  |
| 4     | Adaptive Intelligence                                         | Planned  |
| 5     | Development Flight Recorder                                   | Planned  |
| 6     | Experiment Engine                                             | Planned  |
| 7     | Optimization and Profiling                                    | Planned  |
| 8     | Automation and Monitoring                                     | Planned  |
| 9     | Interactive Terminal UI                                       | Planned  |
| 10    | Hardening and release                                         | Planned  |

## Related documents

- [project-genome.md](project-genome.md) — implemented inventory pipeline and planned parsing.
- [impact-engine.md](impact-engine.md) — planned change impact design.
- [adaptive-intelligence.md](adaptive-intelligence.md) — planned statistics and baselines.
- [experiment-engine.md](experiment-engine.md) — planned worktree experiments.
- [automation.md](automation.md) — planned monitoring and authorization.
- [../database.md](../database.md), [../security.md](../security.md),
  [../configuration.md](../configuration.md), [../testing.md](../testing.md),
  [../limitations.md](../limitations.md).
