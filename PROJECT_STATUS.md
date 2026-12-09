# Whaleum Project Status

**Last updated:** 2026-12-09
**Version:** 0.1.0
**Current phase:** Phase 1 complete — Project Genome (inventory) and CLI foundation
**Next phase:** Phase 2 — Project Genome (symbols, imports, dependency graph, incremental indexing)

This document reflects the actual state of the implementation. It must be updated whenever
a phase completes or a significant capability changes.

## Completed phases

### Phase 0 — Repository and architecture ✅

- Environment verified: Node.js 26.12.1 (built-in `node:sqlite` working), pnpm 12.16.1,
  Git 2.56.0, Linux.
- Package structure established under `src/` with `cli`, `services`, `core`, `database`,
  `shared` and `tests/`.
- TypeScript strict configuration, tsup build, Vitest, ESLint (typescript-eslint) and
  Prettier configured.
- Architecture, module boundaries, command hierarchy, configuration schema and initial
  database schema defined and documented.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` all pass.
- Documentation set exists (README, architecture, database, security, configuration, CLI
  reference, testing, limitations).

### Phase 1 — CLI and project initialization ✅

- Commander CLI with exit-code mapping, JSON envelopes, color control and EPIPE handling.
- Configuration: Zod schemas, user/project config, atomic writes, backups, reset.
- SQLite: `node:sqlite` wrapper, WAL, foreign keys, integrity check, migrations with
  checksum validation.
- `whaleum init`: project discovery, deterministic project id, Git probe, initial inventory
  scan with hashing, indexing job and event records, rollback on failure.
- `whaleum inspect`: project structure, inventories, languages, manifests, tooling and
  frameworks with evidence, explicit analysis-status reporting.
- `whaleum status`: index state, database size/integrity/version, recent events, honest
  "not implemented" markers for health metrics.
- `whaleum doctor`: environment, configuration, data directory, database integrity/schema,
  parser availability and automation status.
- `whaleum config show|validate|edit|reset`.
- Tests: 25 passing (5 test files), including CLI integration against the built binary.
- Git repository initialized with a baseline commit; pushed to the private GitHub
  repository `Tavexis/whaleum`. A private push should follow each completed version/phase.

## Active tasks

- (none) — preparing Phase 2 design and planner review.

## Pending tasks

1. Planner review of Phase 0/1 code, tests and documentation; address findings.
2. Phase 2: Tree-sitter integration and language adapters for symbol/import extraction.
3. Phase 2: symbol, location and dependency-edge persistence; graph queries.
4. Phase 2: incremental indexing, filesystem change detection and index consistency checks.

## Known defects

- None known at this time. The test suite is green.

## Architectural decisions

| Decision                                                        | Rationale                                                                                                                                                                                     |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Use `node:sqlite` instead of `better-sqlite3`                   | Avoids native module builds and ABI risk on Node 26; synchronous API fits CLI usage. Loaded via `process.getBuiltinModule` because tsup rewrites static `node:sqlite` specifiers to `sqlite`. |
| Pin TypeScript 6.0.3                                            | typescript-eslint 8.x does not support TypeScript 7.                                                                                                                                          |
| Project metadata in `<root>/.whaleum/config.json`               | Keeps configuration discoverable and versionable; database stays outside the repository.                                                                                                      |
| Database in `$WHALEUM_DATA_DIR/projects/<projectId>/whaleum.db` | Separates generated data from source; deterministic id `sha256(realpath(root))[0..16]`.                                                                                                       |
| No placeholder commands                                         | Unimplemented systems must not appear as usable commands.                                                                                                                                     |
| Inventory-only analysis in Phase 1                              | Avoids claiming semantic understanding before parsers exist. Capabilities are declared per language.                                                                                          |
| Tests run against built `dist/cli.js`                           | Verifies the actual shipped artifact, including bundling and shebang.                                                                                                                         |

## Test results

Last full run: 2026-12-09

```
pnpm typecheck   PASS
pnpm lint        PASS
pnpm test        PASS — 5 files, 25 tests
pnpm build       PASS — dist/cli.js (119.35 KB)
```

Coverage areas: configuration schema validation, migration application/checksums/foreign
keys, path classification, language detection, walker ignore/symlink/size rules, CLI
lifecycle (init/inspect/status/doctor/config), Git integration, error envelopes and exit
codes.

## Supported languages

Registered adapters (inventory detection only — no parsing yet):

TypeScript, JavaScript, Python, Rust, Go, C, C++, Java, HTML, CSS, JSON, YAML, TOML,
Markdown, Shell.

Each adapter declares `parserAvailable: false`, `analysisLevel: 'inventory-only'` and
explicit limitations. There is no Tree-sitter integration yet.

## Unsupported capabilities

- Symbol, import, export, reference and call extraction.
- Dependency graph construction and queries (`map`, `symbols`, `dependencies`).
- Impact analysis, cycle detection, coupling analysis and affected-test discovery.
- Metric collection, baselines, anomaly detection, trends and rules.
- Experiments, profiling, benchmarking and optimization findings.
- Filesystem monitoring, automation execution, approvals and logs.
- Interactive TUI, dashboard and navigation.
- Export/reporting formats beyond JSON CLI envelopes.
- Cross-platform validation beyond Linux.

## Performance observations

- Initial scan of the bundled test fixture (8 files) completes in ~10–25 ms.
- No large-repository benchmarks have been performed yet. Benchmarks and documented
  hardware/repository characteristics are required before making performance claims.
- Database uses WAL and batched transactions; no performance tuning has been validated at
  scale.

## Data integrity

- Foreign keys enforced; migrations checksummed; corrupt/foreign databases are detected and
  reported by `doctor` and command error paths.
- `init` rolls back generated configuration if initialization fails.
- Configuration writes are atomic (temp file + rename).
