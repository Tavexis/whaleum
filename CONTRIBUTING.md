# Contributing to Whaleum

Thank you for considering a contribution. Whaleum is a deterministic, local-first developer
intelligence tool. Contributions must preserve those properties.

## Ground rules

1. **No AI.** Do not add LLMs, ML inference, embeddings, vector databases, generative
   features or external AI services — not even as optional dependencies.
2. **No fabricated functionality.** Do not register commands, screens or flags that are not
   connected to real analysis. Unsupported capabilities must be reported as unsupported.
3. **No hidden network access.** Whaleum must work fully offline. Do not add telemetry,
   analytics or silent network calls.
4. **Evidence over guesses.** Every analytical output must be traceable to project data and
   documented methodology. Distinguish verified facts from heuristics.
5. **Keep it modular.** Respect the module boundaries described in
   [docs/architecture/overview.md](docs/architecture/overview.md). Keep database access behind
   repositories, business logic independent of the terminal, and integrations behind adapters.
6. **No unrequested features.** Do not silently expand scope beyond the specification.

## Development setup

Requirements: Node.js >= 22.5, pnpm, Git.

```bash
pnpm install
pnpm typecheck
pnpm lint
pnpm test
```

Notes:

- `node:sqlite` is loaded through `process.getBuiltinModule('node:sqlite')`. Do not replace it
  with a static import; the bundler rewrites `node:` specifiers incorrectly for this module.
- `pnpm test` runs `pnpm build` first because integration tests execute `dist/cli.js`.
- `pnpm approve-builds` may be required on first install to allow the `esbuild` install script.
  The allow-list lives in `pnpm-workspace.yaml`.

## Making changes

1. Open an issue or describe the task before large changes.
2. Follow the existing TypeScript style: strict types, explicit interfaces, no `any` unless
   justified, no unused exports.
3. Add or update tests:
   - Unit tests for pure logic (`tests/unit/`).
   - Integration tests for command behavior (`tests/integration/`).
4. Update documentation when behavior, configuration or limitations change.
5. Run the full check before submitting:

```bash
pnpm typecheck && pnpm lint && pnpm test
```

## Commit conventions

Use clear, imperative commit subjects, for example:

- `feat: add symbol extraction for TypeScript`
- `fix: handle unreadable files during scan`
- `docs: document baseline safeguards`
- `test: cover migration checksum validation`

Keep commits focused. Do not mix unrelated refactors with behavior changes.

## Reporting bugs

Include:

- Whaleum version (`whaleum version`)
- Node.js, pnpm, Git and OS versions
- Exact command executed
- Expected and actual output
- Whether the project is a Git repository
- Relevant excerpts of `.whaleum/config.json` if configuration is involved

Do not attach proprietary source code unless necessary; prefer minimal reproductions.

## Architecture changes

Architectural changes (database schema, module boundaries, command hierarchy, statistical
methodology) require documentation updates in `docs/architecture/` and a note in
`PROJECT_STATUS.md`. Database schema changes require a new migration; never edit an applied
migration.

## License

By contributing, you agree that your contributions are licensed under the MIT License.
