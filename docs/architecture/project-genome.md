# Project Genome

The Project Genome is Whaleum's structured representation of a software project. It is the
foundation every other system builds on.

**Current status: inventory layer implemented; parsing, symbols and graph are planned.**

## Implemented today (Phase 1)

The implemented part of the Genome answers: _what files exist, what do they appear to be, and
what project-level tooling do they imply?_ It does not claim semantic understanding.

### Pipeline

```
walkProject (ignore rules, limits, symlinks)
  → inspectFile (read, binary check, sha256 hash)
  → classifyPath (source/test/config/manifest/docs/binary/other)
  → persist inventory (files + file_hashes)
  → discoverProject (manifests, tooling, frameworks, languages)
  → record indexing job + events
```

### Filesystem walker (`src/core/genome/walker.ts`)

- Reads `.gitignore` and `.whaleumignore` from the project root.
- Applies built-in excludes (`.git`, `.whaleum`, dependency and build directories, caches,
  logs, minified files, source maps) plus configured excludes.
- Never follows symlinks by default; when enabled, rejects targets outside the real project
  root and detects visited-directory cycles.
- Skips files above `indexing.maxFileSizeBytes` (default 5,000,000 bytes) and records skip
  reasons.
- Bounds traversal depth and the number of recorded skip entries to keep output manageable.
- Sorts results by relative path for deterministic output.
- Records skipped entries by reason: `ignored`, `symlink`, `symlink-outside-root`, `too-large`,
  `unreadable`, `special-file`, `depth-limit`, `cycle`.

### File inspection and hashing

- Each candidate file is read once, checked for NUL bytes in the first 8 KiB to detect binary
  content, and hashed with SHA-256.
- Inventory rows store path, kind, detected language, byte size, mtime, content hash and
  binary flag. Historic hashes are retained in `file_hashes` with first/last seen timestamps.
- Full source contents are not stored in SQLite.

### Classification (`src/core/genome/classify.ts`)

Kinds: `source`, `test`, `config`, `manifest`, `docs`, `binary`, `other`.

- Manifests are recognised from a fixed set of filenames (`package.json`, `Cargo.toml`,
  `go.mod`, lockfiles, build files, and others).
- Tests are recognised by directory names (`test`, `tests`, `__tests__`, `spec`, ...) and
  filename patterns (`*.test.ts`, `*_test.py`, `*Test.java`, ...).
- Documentation is recognised by extension and by name prefixes (`README`, `CHANGELOG`,
  `LICENSE`, ...) plus documentation directories.
- Configuration covers known config filenames, common config filename patterns (for example
  `*.config.ts`, `tsconfig*.json`, `Dockerfile`, `docker-compose*.yml`) and `.github` /
  `.devcontainer` trees.
- Remaining supported code extensions are `source`; everything else is `other`.

### Language registry (`src/core/genome/languages.ts`)

Adapters are registered for TypeScript, JavaScript, Python, Rust, Go, C, C++, Java, HTML,
CSS, JSON, YAML, TOML, Markdown and Shell.

Every adapter currently declares:

```ts
{
  parser: 'none',
  parserAvailable: false,
  analysisLevel: 'inventory-only',
  capabilities: { symbols: false, imports: false, exports: false, references: false },
  limitations: ['Inventory-only in this release; AST parsing is not yet available.']
}
```

These declarations are surfaced in `init`, `inspect`, `status` and `doctor` output so users
can see exactly what is and is not analysed.

### Project discovery (`src/core/genome/discovery.ts`)

Discovery produces evidence-backed project facts:

- **Manifests** present at the analysed paths.
- **Package managers** inferred from lockfiles and manifest fields, each with the exact
  evidence string (for example `pnpm-lock.yaml`).
- **Build systems** from scripts, config files and build manifests.
- **Frameworks/tooling** from dependency names, config-file presence and manifest tokens for
  JavaScript, Python, Rust, Go and Java ecosystems. Framework detection is evidence-based and
  does not prove runtime usage.
- **Source, test and documentation directories**, including `apps/*` and `packages/*`
  conventions.
- **Workspace packages** from `apps/*` and `packages/*` manifest placement.
- **Languages** with file counts and byte totals.

Warnings are attached to discovery output, including the explicit statement that inventory
analysis is the current limit.

### Persistence

Tables `files`, `file_hashes`, `indexing_jobs` and `events` (see
[../database.md](../database.md)). Inventory replacement is transactional and computes
added/changed/unchanged/removed counts.

### Commands exposing the Genome today

- `whaleum init` — performs the first inventory scan.
- `whaleum inspect` — reports structure, languages, tooling and analysis status.
- `whaleum status` — reports index state and recent events.
- `whaleum doctor` — reports parser availability and database consistency.

`map`, `symbols`, `dependencies`, `index` and `reindex` are **not registered** yet because
their underlying analysis does not exist.

## Planned (Phase 2+)

### Language adapters with Tree-sitter

Each adapter will declare supported extensions, parser implementation, and symbol/import/
export/reference capabilities, with parser availability and analysis confidence reported at
runtime. The existing capability declarations are the contract these adapters must fulfil.

Fallback behaviour for unsupported languages remains: files are inventoried and explicitly
marked as unsupported for deeper analysis.

### Symbol extraction

Planned extraction: files, modules, functions, classes, methods, interfaces, types, imports,
exports, namespaces, components, declarations, signatures where supported, source locations
(line/column ranges) and references where supported. Source text will not be duplicated into
SQLite; only locations and metadata.

### Relationship graph

A directed graph with typed nodes and edges (imports, exports, calls, references, extends,
implements, includes, tests, configuration and build dependencies). Edges will record their
evidence and whether they are direct or inferred. Graph persistence and traversal algorithms
follow in Phase 3.

### Incremental indexing

Content hashes already exist. Phase 2 will add change detection by hash, dependency
invalidation, deleted/renamed file handling, queued background indexing, consistency checks
and a full rebuild path.

## Limitations

- No AST parsing, symbol extraction, import extraction or reference analysis exists yet.
- Language detection is extension-based; ambiguous files and extensionless scripts are not
  parsed.
- Framework and build-system detection is heuristic and manifest-based.
- Binary detection samples only the first 8 KiB for NUL bytes.
- Large files above the configured limit are skipped and reported, not analysed.
