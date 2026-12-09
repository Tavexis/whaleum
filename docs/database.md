# Database

Whaleum stores project knowledge in a local SQLite database. Access is synchronous, local and
fully offline, using the Node.js built-in `node:sqlite` module.

## Connection layer

`src/database/connection.ts` wraps `DatabaseSync`:

- Loaded via `process.getBuiltinModule('node:sqlite')` because the bundler rewrites static
  `node:sqlite` imports to an invalid `sqlite` specifier.
- Pragmas applied on open: `foreign_keys = ON`, `busy_timeout = 5000`,
  `journal_mode = WAL` (file databases only), `synchronous = NORMAL`.
- Typed `queryAll`, `queryOne`, `run`, `exec`, nested-safe `transaction`, `integrityCheck`,
  schema-version get/set and idempotent `close`.
- Failures are wrapped in `DatabaseError` with the failing SQL attached (never silently
  swallowed).

## Storage locations

| Data                  | Location                                                        |
| --------------------- | --------------------------------------------------------------- |
| Project configuration | `<root>/.whaleum/config.json`                                   |
| User configuration    | `$XDG_CONFIG_HOME/whaleum/config.json`                          |
| Data directory        | `$WHALEUM_DATA_DIR` → user `dataDir` → `$XDG_DATA_HOME/whaleum` |
| Database              | `<dataDir>/projects/<projectId>/whaleum.db`                     |
| Log                   | `<dataDir>/projects/<projectId>/whaleum.log`                    |

`projectId = sha256(realpath(root)).slice(0, 16)`. The database is not stored inside the
repository by default, and source files are never copied into SQLite.

## Migrations

`src/database/migrator.ts`:

- Creates `schema_migrations (version, name, checksum, applied_at)`.
- Applies migrations in ascending version order inside transactions.
- Verifies the SHA-256 checksum of every applied migration and refuses to run if an applied
  migration changed.
- Refuses to open a database whose schema version is newer than the application supports.
- Sets `PRAGMA user_version` to the latest version.

Rules for contributors: never edit an applied migration; always add a new numbered migration.

## Schema (migrations 001–002)

### `projects`

Registered projects: `id` (PK), `name`, `root_path` (unique), `git_branch`, `git_commit`,
`created_at`, `updated_at`, `last_scan_at`.

### `project_configs`

Per-project key/value configuration snapshots: `project_id` (FK), `key`, `value_json`,
`updated_at`, PK `(project_id, key)`.

### `files`

Current inventory: `id`, `project_id` (FK), `path`, `kind`, `language`, `size_bytes`,
`mtime_ms`, `content_hash`, `is_binary`, `indexed_at`, unique `(project_id, path)`. Indexed by
kind, language and content hash.

### `file_hashes`

Hash history: `(project_id, path, content_hash)` PK, `first_seen_at`, `last_seen_at`, indexed
by content hash.

### `commits`

Recorded commits: `id`, `project_id`, `hash`, `branch`, author fields, `committed_at`,
`subject`, `is_current`, `recorded_at`, unique `(project_id, hash)`.

### `events`

Flight-recorder events: `id`, `project_id`, `type`, `timestamp`, `commit_hash`, `path`,
`metadata_json`, `result`, `duration_ms`. Indexed by time and type. `init` records
`scan.completed` / `scan.failed` and `project.initialized`.

### `metric_definitions`

Seeded catalogue of measurable metrics with `key`, `name`, `unit`, `description` and
`direction` (`lower`/`higher`/`neutral`). Migration 002 seeds build/test/lint duration, test
counts, file counts, total bytes, lines of code, average complexity, memory usage, startup
time and request latency P95.

### `measurements`

Historical observations: `id`, `project_id`, `metric_key` (FK to definitions), `value`,
`timestamp`, `commit_hash`, `context_json`. Indexed by project/metric/time. No measurements
are collected yet.

### `indexing_jobs`

Scan jobs: `id`, `project_id`, `mode`, `status` (`running`/`completed`/`failed`),
`started_at`, `finished_at`, `files_seen`, `files_indexed`, `errors`, `metadata_json`.

Tables for symbols, dependencies, baselines, anomalies, rules, experiments, benchmarks,
profiling and automation approvals will be added by migration when those features are
implemented.

## Data integrity

- Foreign keys enforced; deleting a project cascades to its files, hashes, events and jobs.
- Inventory replacement and job updates run in transactions.
- `PRAGMA integrity_check` is exposed through `status` and `doctor`.
- Checksum verification detects modified migrations and foreign/newer schemas.
- Configuration writes are atomic; database writes rely on SQLite's transactional guarantees.

## Backup, restore and cleanup

Not implemented as user features yet. Until they exist, the database is a single file that
can be copied while Whaleum is not running (WAL checkpointing makes this safest after a clean
exit). Do not delete source files when managing Whaleum metadata; deleting
`<dataDir>/projects/<projectId>/` removes only generated Whaleum data.

## Performance notes

- Synchronous SQLite is appropriate for short-lived CLI commands; no long-running daemon
  exists yet.
- Inventory writes are batched in a single transaction per scan.
- Queries are indexed for project, kind, language, hash and time.
- No large-repository benchmarks have been run yet; performance claims are deferred until
  measured on documented hardware and repository sizes.
