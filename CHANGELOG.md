# Changelog

All notable changes to Whaleum are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Planned

- Phase 3: Impact Engine — call graph extraction, cycle detection, coupling analysis, affected-test discovery.
- Phase 3: Metric collection, baselines, anomaly detection, trends and rules.
- Documentation for each architecture subsystem will be updated as implementation lands.

## [0.2.0] — 2026-12-10

Phase 2: Project Genome — symbol extraction, import/export extraction, dependency graph,
incremental indexing.

### Added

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
- Database migration 003: `symbols`, `dependencies`, `file_parse_state` tables
  with indexes for efficient queries.
- Incremental indexing (`whaleum index`): content-hash based change detection, retry
  failed parses, clean removed files, `file_parse_state` tracks parser version and syntax errors.
- Full rebuild (`whaleum reindex`): clears and reparses all files.
- New CLI commands: `map`, `symbols`, `dependencies`, `index`, `reindex` (registered, no placeholders).
- Shared genome vocabulary: `SYMBOL_KINDS`, `DEPENDENCY_KINDS`, `DEPENDENCY_RESOLUTIONS`, `PARSE_STATUSES`.
- Parser runtime availability check with detailed diagnostics (`whaleum doctor`).
- Updated language adapters: syntax-level capabilities declared for 9 languages,
  explicit limitations documented per language.
- Updated reporting: `inspect`, `status`, `doctor` report honest parse/symbol/dependency coverage,
  parser availability, and counts.
- Tests: 26 tests covering symbol/import extraction, deterministic resolution, incremental/full indexing.

### Changed

- `whaleum init` now performs full semantic index after inventory scan; degrades to inventory-only
  with a warning if parser runtime is unavailable.
- `whaleum inspect` shows genome index summary (symbols, dependencies, parse status by language).
- `whaleum status` shows genome totals, dependency resolution breakdown, parse status counts.
- `whaleum doctor` validates parser runtime and all nine grammar wasm files.
- Database schema version incremented to 3 (migration 003).
- `web-tree-sitter` externalized in tsup config to avoid bundling Emscripten runtime.

### Known limitations

- Syntax-level analysis only: call graphs, reference graphs, and type-aware resolution are not implemented.
- tsconfig path aliases, project references, virtual environments, Cargo dependencies,
  classpath archives, and preprocessor conditionals are not evaluated.
- No impact, intelligence, experiment, optimization, automation or TUI features.
- Only the commands listed above are registered. Commands for unimplemented systems are
  deliberately absent.
- Linux is the primary supported platform.

## [0.1.0] — 2026-12-09

Phase 0 and Phase 1. First working foundation.

### Added

- TypeScript project scaffold with pnpm, tsup build, Vitest, ESLint and Prettier.
- Commander-based CLI with consistent JSON envelopes, exit codes, `--json`, `--no-color`,
  `--verbose` and `--root` options, and EPIPE-safe output.
- Commands:
  - `whaleum init` — initialize project configuration, SQLite database and initial inventory.
  - `whaleum inspect` — show project structure, languages, manifests, tooling and frameworks.
  - `whaleum status` — show index, database integrity and recent events.
  - `whaleum doctor` — diagnose environment, configuration and database health.
  - `whaleum config show|validate|edit|reset` — inspect and maintain configuration.
  - `whaleum version` — print version and runtime information.
- Configuration system: Zod-validated project and user configuration, atomic writes, backup
  and reset support, environment-aware paths.
- SQLite persistence using Node.js built-in `node:sqlite`, with versioned migrations,
  checksum verification, foreign keys and WAL mode.
- Migration 001: core schema (projects, configs, files, file hashes, commits, events, metric
  definitions, measurements, indexing jobs).
- Migration 002: seed metric definitions.
- Project Genome inventory layer:
  - Filesystem walker with `.gitignore`/`.whaleumignore` support, built-in excludes,
    symlink safety and file-size limits.
  - Language registry for 15 languages with explicit capability and limitation declarations.
  - File classifier (source, test, config, manifest, docs, binary, other).
  - Discovery of manifests, source/test/docs directories, workspace packages, package
    managers, build systems and frameworks with evidence records.
  - Content hashing and inventory persistence, with project events and indexing jobs.
- Git probe adapter (availability, branch, commit, dirty state, remote, last commit).
- Tests: 25 tests covering configuration schema, migrations, classification, walker safety
  and CLI integration against the built binary.
- Documentation: README, contributing guide, architecture overview and subsystem documents,
  database, security, configuration, CLI reference, testing, limitations and project status.

### Known limitations

- Inventory analysis only; symbols, imports, references and dependency graphs are not
  implemented.
- No impact, intelligence, experiment, optimization, automation or TUI features.
- Only the commands listed above are registered. Commands for unimplemented systems are
  deliberately absent.
- Linux is the primary supported platform.

[Unreleased]: https://example.invalid/whaleum/compare/v0.2.0...HEAD
[0.2.0]: https://example.invalid/whaleum/releases/tag/v0.2.0
[0.1.0]: https://example.invalid/whaleum/releases/tag/v0.1.0
