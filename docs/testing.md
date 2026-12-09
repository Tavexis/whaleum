# Testing

Testing is mandatory in Whaleum. A feature is not complete because it compiles: it needs tests,
handled error cases, documentation and integration into the product.

## Running tests

```bash
pnpm test        # builds dist/ first (pretest), then runs Vitest once
pnpm test:watch  # watch mode
pnpm typecheck   # tsc --noEmit
pnpm lint        # eslint .
```

Integration tests execute the built CLI at `dist/cli.js`, so `pnpm build` must succeed first.
This is enforced by the `pretest` script and verifies the shipped artifact, including
bundling and the shebang.

## Test layout

```
tests/
  helpers/cli.ts        temp fixtures, CLI spawner, JSON parsing
  unit/
    configuration/schema.test.ts
    database/migrator.test.ts
    genome/classify.test.ts
    genome/walker.test.ts
  integration/
    cli.test.ts
```

## Current coverage

### Unit

- **Configuration schema:** defaults, unknown-field rejection, semantic validation
  (`minimumSamples <= windowSize`), user configuration validation, deterministic project id.
- **Migrations:** first application, idempotency, core table creation, metric seeding, foreign
  key cascades, checksum tamper detection, newer-schema rejection.
- **Classification:** manifest/source/test/docs/config/binary/other classification and
  predicate behavior.
- **Language detection:** extension mapping, declared capabilities/limitations.
- **Walker:** ignore rules (`.gitignore`, excludes), built-in metadata exclusion, size limits,
  symlink skipping by default, safe symlink following when enabled.

### Integration

Against the built binary, in isolated temporary directories with separate HOME, XDG and
Whaleum data directories:

- `init` succeeds and produces a real inventory.
- `inspect` reports files, languages, manifests, source/test directories and frameworks, and
  marks symbols as not implemented.
- Commands resolve the project from a subdirectory.
- `status` reports schema version, integrity and honest feature markers.
- `doctor` passes for a healthy project and fails for a missing configuration.
- `config show` / `config validate` / `config reset --yes` (with backup file verification).
- Double `init` exits 5 with `ALREADY_INITIALIZED`.
- Uninitialized project exits 5 with `PROJECT_NOT_INITIALIZED`.
- Git integration records branch and commit.

Total: 5 test files, 25 tests.

## Fixtures

Tests create fixtures programmatically in `/tmp/opencode` via `tests/helpers/cli.ts`. Each
project gets its own `WHALEUM_DATA_DIR`, `HOME`, `XDG_CONFIG_HOME` and `XDG_DATA_HOME`, so
tests never touch the real user environment. Fixtures include a TypeScript project with
manifests, tests, docs, `.gitignore`, an ignored `node_modules` file and a CI workflow.

No live network access is required or used by tests.

## Planned tests

- Parsing adapters and symbol extraction per language (Phase 2).
- Import/export extraction and graph traversal, including cycles (Phase 2–3).
- Impact scoring breakdowns and affected-test evidence (Phase 3).
- Statistical functions against known datasets: empty, small samples, constants, outliers,
  trends, change points, missing data, irregular sampling (Phase 4).
- Repository read/write behavior at scale, pagination and transaction boundaries.
- Experiment lifecycle and worktree cleanup safety (Phase 6).
- Benchmark reproducibility and environment checks (Phase 7).
- Filesystem monitoring debounce, bursts, cancellation and recovery (Phase 8).
- TUI rendering in non-interactive and narrow terminals (Phase 9).
- Cross-platform and clean-install verification (Phase 10).
- Regression tests for every fixed defect.

## Release requirements

Before a release candidate: typecheck, lint, unit/integration/system tests, migration
verification, CLI command verification, clean-install verification, offline verification and
documented known limitations. Never hide failing tests.
