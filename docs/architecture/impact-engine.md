# Change Impact Engine

**Status: not implemented. This document describes the planned design.**

The Change Impact Engine will determine which parts of a project may be affected by a change,
using the Project Genome graph and deterministic traversal. It will never use AI-generated
predictions.

## Prerequisites

- Phase 2: symbol extraction, import/export edges and persisted graph.
- Test relationship evidence (direct imports, naming conventions, framework metadata, coverage
  reports where available).

Until those exist, no impact commands are registered.

## Planned dependency analysis

- Direct dependency lookup and reverse dependency lookup.
- Transitive dependency traversal with configurable depth limits.
- Dependency depth and centrality metrics.
- Circular dependency detection using strongly connected components.
- Highly connected module detection.
- Unused dependency detection only where evidence is sufficient.
- Module coupling measurements.

## Planned change impact workflow

For `whaleum impact <path>`:

1. Resolve the requested file (reject paths outside the project).
2. Retrieve its symbols and locations.
3. Retrieve incoming and outgoing edges with evidence.
4. Traverse reverse dependencies to a bounded depth.
5. Identify potentially affected modules.
6. Identify related tests using explicit evidence first, heuristics second.
7. Identify related configuration and build dependencies.
8. Compute structural impact metrics.
9. Present the evidence used for each result.
10. List unknown or unsupported relationships explicitly.

## Impact scoring

The score will be transparent and configurable. Candidate factors:

- Direct dependents.
- Transitive dependents.
- Dependency depth.
- Module centrality.
- Public API exposure.
- Test coverage information when available.
- Historical failure associations when available.
- Change size.
- Previous changes to related modules.

Every score will include its component breakdown. A score is an impact indicator, **not** a
failure probability. Output will say so.

Example shape:

```
Impact score: 72/100
  Direct dependents        8
  Transitive dependents   19
  Related tests           12
  Public interfaces        3
```

## Test relationship discovery

Evidence hierarchy:

1. Explicit test imports of the changed module.
2. Test file path conventions for the source path.
3. Framework metadata (for example test configuration include patterns).
4. Coverage reports, when present.

Results will label each relationship as direct or heuristic. Heuristic associations are never
presented as proof of coverage.

## Circular dependencies

Cycles will be reported as strongly connected components with an example path, for example:

```
src/a.ts -> src/b.ts -> src/c.ts -> src/a.ts
```

## Planned commands

```
whaleum impact [path]
whaleum impact --symbol <name>
whaleum dependencies <path>
whaleum cycles
whaleum coupling
whaleum affected-tests <path>
```

These commands will be registered only when the underlying graph and evidence exist, with
tests and documentation.

## Non-goals

- Predicting runtime failures as probabilities.
- Ranking developers or changes.
- Any ML or generative component.
