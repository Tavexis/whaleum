# Changelog

All notable changes to Whaleum are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Planned

- Phase 2: Project Genome — Tree-sitter adapters, symbol extraction, import/export extraction,
  relationship graph persistence, incremental indexing.
- Documentation for each architecture subsystem will be updated as implementation lands.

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

[Unreleased]: https://example.invalid/whaleum/compare/v0.1.0...HEAD
[0.1.0]: https://example.invalid/whaleum/releases/tag/v0.1.0
