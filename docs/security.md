# Security and Privacy

Whaleum is local-first by design. Security and privacy are product requirements, not add-ons.

## Local-first guarantees (current release)

- No telemetry, analytics, crash reporting or usage tracking.
- No hidden network connections; Whaleum makes none during normal operation.
- No accounts, API keys or cloud storage.
- Project source code never leaves the machine.
- No AI services or model providers are contacted or bundled.
- `git` is invoked locally via `execFile` with argument arrays; no shell strings are
  constructed.

## Filesystem boundaries

- The walker respects `.gitignore`, `.whaleumignore`, built-in excludes and configured
  excludes.
- Dependency directories, build outputs, caches, logs, minified files and source maps are
  excluded by default.
- Symlinks are not followed by default. When `indexing.followSymlinks` is enabled, symlink
  targets outside the real project root are refused, and visited-directory cycles are skipped.
- Files above the configured size limit are skipped and reported.
- Unreadable paths are skipped with a recorded reason; they do not abort the scan.
- The `.whaleum` metadata directory and Whaleum's data directory (if inside the project) are
  always excluded from scans.
- Binary detection avoids treating large binary payloads as source text.

## Command execution (planned)

Whaleum does **not execute project scripts** in the current release. When authorized checks
are introduced, they will follow these rules:

- Explicit authorization before the first execution of any command.
- The exact command is displayed at authorization time.
- Approvals stored in project configuration and revocable.
- Argument arrays instead of shell command construction.
- Timeouts, output limits, cancellation, working-directory restrictions and exit-code capture.
- No elevated privileges are ever requested automatically.
- Every execution is logged with trigger, authorization source, timing and result.

## Git safety

Whaleum currently only reads Git state (`rev-parse`, `status`, `config`, `log`). It does not
commit, reset, checkout, merge, force-push or delete changes.

Future experiment and automation features must:

- Never silently delete user changes, reset branches, force-push, overwrite working trees,
  merge experiments or remove untracked files.
- Provide previews and confirmations for destructive operations.
- Check for uncommitted changes before repository-affecting operations.

## Data handling

- Whaleum metadata lives outside the repository by default
  (`$XDG_DATA_HOME/whaleum` or `$WHALEUM_DATA_DIR`).
- Removing `<dataDir>/projects/<projectId>/` deletes Whaleum's generated data without touching
  source files.
- Database files may contain project paths, file hashes and metadata; treat them as local
  project data with normal filesystem permissions.
- Configuration files are written atomically with mode `0600`.
- Logs are local; verbose logs may include paths and error details but not full file contents.

## Input validation

- Configuration is validated with strict Zod schemas; unknown keys are rejected.
- CLI inputs are parsed by Commander; invalid usage exits with code 2.
- SQL is parameterized; repositories never interpolate user values into statements.
- JSON output is produced with `JSON.stringify`, so values are properly escaped.

## Reporting vulnerabilities

Report security issues privately to the maintainers rather than opening a public issue. Include
the Whaleum version, platform, reproduction steps and impact. Do not include real project
secrets in reports; use minimal synthetic reproductions.
