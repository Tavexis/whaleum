# Whaleum Project Status

**Last updated:** 2026-12-10
**Version:** 0.2.0
**Current phase:** Phase 2 complete — Project Genome (symbols, imports, dependency graph, incremental indexing)
**Next phase:** Phase 3 — Impact Engine (call graph, cycle detection, coupling, affected tests)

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
- Tests: 26 passing (5 test files), including CLI integration against the built binary.
- Git repository initialized with a baseline commit; pushed to the private GitHub
  repository `Tavexis/whaleum`. A private push should follow each completed version/phase.

### Phase 2 — Project Genome (symbols, imports, dependency graph, incremental indexing) ✅

- Tree-sitter WASM integration via `web-tree-sitter@0.20.8` + `tree-sitter-wasms@0.1.13`.
- Nine language grammars with deterministic symbol and import extraction:
  TypeScript, TSX, JavaScript, Python, Go, Rust, Java, C, C++.
- Symbol extraction: functions, methods, classes, interfaces, structs, unions, enums,
  types, traits, impls, modules, namespaces, variables with qualified names, signatures,
  1-based locations, export evidence.
- Import/export/include/use/require extraction with deterministic resolution:
  Node/ECMAScript (package.json, workspace packages, bare specifiers, relative paths),
  Python (relative/absolute imports, stdlib), Go (go.mod module path, package directories),
  Rust (crate/self/super paths, std/core/alloc), Java (import declarations, classpath),
  C/C++ (quoted vs angle-bracket includes).
- Database schema (migration 003): `symbols`, `dependencies`, `file_parse_state` tables
  with indexes for efficient queries.
- Incremental indexing (`whaleum index`): content-hash based change detection, retry
  failed parses, clean removed files, `file_parse_state` tracks parser version and syntax errors.
- Full rebuild (`whaleum reindex`): clears and reparses all files.
- New CLI commands: `map`, `symbols`, `dependencies`, `index`, `reindex` (registered, no placeholders).
- Updated reporting: `inspect`, `status`, `doctor` report honest parse/symbol/dependency coverage,
  parser availability, and counts.
- Limitations declared per language (syntax-level only: no call graphs, references, type resolution).

## Active tasks

- (none) — Phase 2 complete.

## Pending tasks

1. Phase 3: Call graph extraction, cycle detection, coupling analysis, affected-test discovery.
2. Phase 3: Metric collection, baselines, anomaly detection, trends and rules.
3. Phase 4: Experiments, profiling, benchmarking, optimization findings.
4. Phase 5: Filesystem monitoring, automation execution, approvals and logs.
5. Phase 6: Interactive TUI, dashboard and navigation.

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
| Syntax-level analysis in Phase 2                                | Deterministic AST-based symbol/import extraction without type resolution; honest about limitations.                                                                                           |
| Tests run against built `dist/cli.js`                           | Verifies the actual shipped artifact, including bundling and shebang.                                                                                                                         |
| `web-tree-sitter` externalized in tsup                          | Avoids bundling Emscripten runtime; wasm files loaded from `tree-sitter-wasms` package at runtime.                                                                                            |

## Test results

Last full run: 2026-12-10

```
pnpm typecheck   PASS
pnpm lint        PASS
pnpm test        PASS — 5 files, 26 tests
pnpm build       PASS — dist/cli.js (218.14 KB)
```

Coverage areas: configuration schema validation, migration application/checksums/foreign
keys, path classification, language detection, walker ignore/symlink/size rules, CLI
lifecycle (init/inspect/status/doctor/config), Git integration, error envelopes and exit
codes, symbol/import extraction, deterministic resolution, incremental/full indexing.

## Supported languages

Registered adapters with syntax-level analysis (Tree-sitter):

TypeScript (.ts, .mts, .cts), TSX (.tsx), JavaScript (.js, .jsx, .mjs, .cjs),
Python (.py, .pyi), Go (.go), Rust (.rs), Java (.java), C (.c, .h), C++ (.cc, .cpp, .cxx, .hpp, .hxx, .hh).

Each adapter declares `parserAvailable: true`, `analysisLevel: 'syntax'`, `parser: 'tree-sitter-wasm'`,
and explicit limitations (no call graphs, no type resolution, etc.).

Inventory-only adapters (no parsing):

HTML, CSS, JSON, YAML, TOML, Markdown, Shell.

## Unsupported capabilities

- Call graph construction and queries.
- Reference graphs, type-aware resolution, and semantic analysis.
- Impact analysis, cycle detection, coupling analysis and affected-test discovery.
- Metric collection, baselines, anomaly detection, trends and rules.
- Experiments, profiling, benchmarking and optimization findings.
- Filesystem monitoring, automation execution, approvals and logs.
- Interactive TUI, dashboard and navigation.
- Export/reporting formats beyond JSON CLI envelopes.
- Cross-platform validation beyond Linux.

## Performance observations

- Initial scan of the bundled test fixture (8 files) completes in ~10–25 ms.
- Full reindex of the Whaleum codebase (75 files, 343 KiB) completes in ~200–400 ms.
- No large-repository benchmarks have been performed yet. Benchmarks and documented
  hardware/repository characteristics are required before making performance claims.
- Database uses WAL and batched transactions; no performance tuning has been validated at
  scale.

## Data integrity

- Foreign keys enforced; migrations checksummed; corrupt/foreign databases are detected and
  reported by `doctor` and command error paths.
- `init` rolls back generated configuration if initialization fails.
- Configuration writes are atomic (temp file + rename).
- Incremental indexing uses content hashes; failed parses are retried; removed files clean all derived data.
