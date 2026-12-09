# Experiment Engine

**Status: not implemented. This document describes the planned design.**

The Experiment Engine will provide isolated, reproducible environments for testing alternative
implementations without touching the developer's main working tree.

## Isolation model

- Experiments use Git worktrees on dedicated branches.
- The main working tree is never modified by experiment operations.
- No experiment is ever merged automatically.
- Destructive operations require previews and explicit confirmation.

## Planned experiment record

- Unique identifier.
- Name and description.
- Creation timestamp.
- Base commit.
- Dedicated branch and worktree path.
- Changed files.
- Test results.
- Benchmark results.
- Metrics.
- Status and final outcome.

## Planned lifecycle

1. Create the experiment record.
2. Record the base project state (commit, dirty state).
3. Create an isolated worktree.
4. Developer edits code in the worktree.
5. Whaleum runs only previously authorized checks.
6. Measurements are collected (build, tests, benchmarks).
7. Results are compared against the base with compatible methodology.
8. Results are recorded.
9. The experiment is kept, merged, archived or discarded with explicit authorization.

## Comparison rules

Comparisons will cover test success, test duration, build duration, benchmark results, memory,
complexity, changed files, dependency changes and static findings.

Whaleum will state when measurements are not directly comparable (different environments,
sample sizes, one-off noisy runs, warm-up effects). It will not claim one implementation is
faster based on a single measurement.

## Safety requirements

- Never auto-merge.
- Never overwrite the main working tree.
- Check for uncommitted changes before operations that could affect the repository.
- Require confirmation for destructive Git operations.
- Provide cleanup previews.
- Preserve or archive results rather than silently deleting them.

## Planned commands

```
whaleum experiment create
whaleum experiment list
whaleum experiment inspect
whaleum experiment compare
whaleum experiment run
whaleum experiment merge
whaleum experiment archive
whaleum experiment discard
```

No experiment commands are registered yet.

## Data model (planned)

Tables for experiments and experiment runs will be added by migration when the feature is
implemented; the current schema intentionally does not create empty tables for unbuilt
features.
