# Limitations

Whaleum reports limitations explicitly rather than simulating completeness. This document
lists what the current release does and does not do.

## Analysis depth

- **Syntax-level analysis for 9 languages.** Whaleum parses TypeScript, TSX, JavaScript,
  Python, Go, Rust, Java, C, C++ with Tree-sitter and extracts symbols (functions, classes,
  methods, interfaces, types, etc.) and imports/exports/includes/uses/requires with
  deterministic resolution.
- **No semantic analysis.** No type resolution, no call graphs, no reference graphs, no
  control-flow analysis. `impact`, `cycles`, `coupling`, `affected-tests` do not exist.
- **No intelligence layer.** No metrics collection, baselines, anomaly detection, trends or
  rules; `learn`, `metrics`, `baseline`, `anomalies`, `trends` and `rules` do not exist.
- **No experiments.** No worktree management, comparison or merge workflows.
- **No profiling or benchmarking.** No complexity, duplication, profiling or optimization
  findings.
- **No automation runtime.** No filesystem monitor, scheduler, authorized command execution or
  automation logs. The `automation` configuration is stored and validated but inert.
- **No TUI.** `ui` and `dashboard` do not exist.
- **No export formats.** Only JSON CLI envelopes are available; CSV and report exports do not
  exist.
- **Incremental indexing works.** `whaleum index` updates changed files; `whaleum reindex`
  rebuilds from scratch. No filesystem watching or background indexing.

## Detection accuracy

- Language detection is extension-based. Extensionless scripts, unusual extensions and
  ambiguous files are not classified as source.
- Binary detection inspects only the first 8 KiB for NUL bytes.
- Framework and build-system detection is evidence-based but does not prove runtime use.
- Test detection uses path conventions; files that do not match conventions may be
  misclassified.
- `.gitignore` handling reads only the root ignore files (plus configured excludes); nested
  per-directory ignore files are not yet loaded.

## Scanning boundaries

- Files larger than `indexing.maxFileSizeBytes` (default 5 MB) are skipped and reported.
- Symlinks are skipped by default. When enabled, only targets inside the project root are
  followed; visited-directory cycles are skipped.
- Unreadable files and directories are skipped with recorded reasons rather than failing the
  whole scan.
- Compressed archives, databases and other binary payloads are inventoried, not decoded.

## Platform and environment

- Linux is the primary supported platform; macOS and Windows are not yet validated.
- Node.js >= 22.5 is required for `node:sqlite`.
- Git features degrade gracefully when Git is unavailable, but no `git`-free alternative
  exists.
- No remote repositories, cloud sync, accounts, telemetry or AI services are used.

## Performance

- No large-repository benchmarks have been published. Do not assume performance at scale.
- Scans read every candidate file once to hash it; very large trees will take correspondingly
  longer.
- SQLite operations are synchronous, which is appropriate for CLI commands but not yet proven
  for long-running background indexing.

## Reliability and recovery

- Interrupted indexing recovery, database backup/restore commands and index consistency
  repair are not implemented.
- `init` rolls back its generated configuration on failure, but a partially written data
  directory may remain; re-running after removing `.whaleum/config.json` recreates it.
- Schema evolution is handled by checksummed migrations; downgrades are refused.

## Documentation scope

Architecture documents for unimplemented systems describe intended designs, not current
behavior. Always check `PROJECT_STATUS.md` and command output for the authoritative state.
