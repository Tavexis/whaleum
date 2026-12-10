# Whaleum

Whaleum is a local-first, deterministic developer intelligence environment for software
projects. It builds a persistent, evidence-based understanding of a repository using static
analysis, file inventories, Git metadata, graph algorithms and statistics.

Whaleum contains **no AI**. There are no large language models, embeddings, vector databases,
chatbots, generative features or external inference services. Every result is derived from
project data and reproducible computation, and every finding is expected to be explainable.

> **Status: Phase 2 complete (Project Genome: symbols, imports, dependency graph, incremental indexing).**
> Whaleum performs syntax-level analysis for TypeScript, TSX, JavaScript, Python, Go, Rust, Java, C, C++:
> it extracts symbols (functions, classes, methods, interfaces, types, etc.) and imports/exports/includes,
> builds a dependency graph with deterministic resolution, and supports incremental reindexing.
> Impact analysis, metrics, experiments, automation and the TUI are **not implemented yet**.
> See [PROJECT_STATUS.md](PROJECT_STATUS.md) and [docs/limitations.md](docs/limitations.md).

## Why Whaleum is different

- **Deterministic** — results come from parsing, graph traversal, statistics and measurement,
  not generated text.
- **Local-first** — project data stays on your machine. No accounts, API keys, telemetry or
  network calls are required.
- **Evidence-based** — outputs distinguish verified facts, partial analysis and unsupported
  capabilities. Nothing is fabricated or estimated to look complete.
- **Persistent** — project knowledge is stored in a local SQLite database and accumulated over
  time.
- **Honest** — unfinished features are reported as unavailable rather than simulated.

## Requirements

- **Node.js >= 22.5** (Whaleum uses the built-in `node:sqlite` module)
- **pnpm** (development and packaging)
- **Git** (optional; Git-aware features report when it is unavailable)
- Linux is the primary supported platform. Other platforms are expected to work but are not
  yet validated.

## Installation

Whaleum is not published to a package registry yet. Install from source:

```bash
git clone <repository-url> whaleum
cd whaleum
pnpm install
pnpm build
node dist/cli.js --help
```

Optionally link the binary globally:

```bash
pnpm link --global
whaleum --help
```

## Quick start

```bash
# Initialize Whaleum in a project directory
cd /path/to/your/project
whaleum init

# Review what Whaleum discovered
whaleum inspect

# Check the index and database health
whaleum status
whaleum doctor

# Inspect configuration
whaleum config show
whaleum config validate
```

Every command supports `--json` for machine-readable output:

```bash
whaleum inspect --json
```

## Core systems (planned architecture)

Whaleum is organized as eight interconnected systems. Only the parts marked implemented
exist today.

| System                            | Purpose                                                             | Status                                             |
| --------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------- |
| Project Genome                    | Structural project representation: files, symbols, dependency graph | Inventory complete; symbols/graphs planned         |
| Change Impact Engine              | Affected components and tests for a change                          | Planned                                            |
| Adaptive Intelligence Engine      | Historical baselines and statistically detected deviations          | Planned                                            |
| Experiment Engine                 | Isolated Git worktree experiments with measured comparison          | Planned                                            |
| Optimization and Profiling Engine | Complexity, duplication, profiling and benchmarks                   | Planned                                            |
| Development Flight Recorder       | Persistent history of events, builds, tests and measurements        | Events for scans recorded; broader history planned |
| Automation and Monitoring Engine  | Filesystem monitoring, authorized checks, scheduling                | Config schema only; no monitor process             |
| Interactive Terminal Environment  | Ink-based TUI dashboard                                             | Planned                                            |

## Architecture

```
src/
  cli/            Commander CLI, output rendering, command registration
  services/       Command orchestration (init, inspect, status, doctor, config)
  core/
    configuration/  Config schema, paths, load/save
    genome/         Walker, classifier, language registry, discovery, scanner
    git/            Git probe adapter
    logging/        Pino logger setup
  database/       node:sqlite wrapper, migrations, repositories
  shared/         Errors, constants, JSON envelope, utilities
tests/
  unit/           Unit tests
  integration/    Built-CLI integration tests
docs/             Architecture and user documentation
```

See [docs/architecture/overview.md](docs/architecture/overview.md) for the full design.

## Privacy and security

- No telemetry, no hidden network connections, no accounts, no API keys.
- Project source code never leaves the machine.
- Scanning respects `.gitignore`, `.whaleumignore`, built-in excludes and configured
  exclusions; symlinks outside the project root are not followed by default.
- Command execution (for future authorized checks) is not implemented yet; no project scripts
  are executed by Whaleum today.

See [docs/security.md](docs/security.md).

## Supported languages

Language adapters are registered for TypeScript, JavaScript, Python, Rust, Go, C, C++, Java,
HTML, CSS, JSON, YAML, TOML, Markdown and Shell. In Phase 1 these adapters provide
**inventory detection only** — file counts and byte sizes. Symbol, import, export and
reference analysis is declared as unavailable rather than approximated.

See [docs/architecture/project-genome.md](docs/architecture/project-genome.md).

## Current limitations

- Inventory-only analysis: no symbols, imports, references or dependency graph.
- No impact, cycle, coupling or affected-test commands.
- No metrics, baselines, anomaly detection or trend analysis.
- No experiments, profiling, benchmarking or automated checks.
- No filesystem monitor or background automation.
- No TUI.
- Commands for unimplemented systems are intentionally **not registered**, so they cannot
  produce placeholder output.

See [docs/limitations.md](docs/limitations.md) for the full list.

## Development

```bash
pnpm install
pnpm typecheck
pnpm lint
pnpm test        # builds dist/ first, then runs Vitest
pnpm build
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/testing.md](docs/testing.md).

## License

[MIT](LICENSE)
