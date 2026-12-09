# Adaptive Intelligence Engine

**Status: not implemented. This document describes the planned design.**

The Adaptive Intelligence Engine will learn each project's normal behaviour from historical
measurements and detect statistically meaningful deviations. It is statistical adaptation, not
AI: no pretrained models, no inference services, no cloud.

## Planned measurements

Only measurements that can be obtained reliably will be collected.

- **Development:** build duration, test duration, test failure count, test count, lint
  duration, dependency installation duration where measurable.
- **Code:** lines of code, cyclomatic complexity, function length, nesting depth, duplication,
  module coupling, dependency count, file growth, public API changes where supported.
- **Performance:** execution duration, memory usage, CPU usage, benchmark results, startup
  time, latency and throughput where applicable.
- **Health:** unresolved test failures, repeated build failures, dependency changes, unusual
  change frequency, repeated modifications, historical regression frequency.

Source-level complexity alone will never be presented as proof of runtime performance.

## Planned statistical methods

Applied selectively according to sample size and data quality:

- Moving averages over configurable windows.
- Exponentially weighted moving averages (EWMA).
- Median and median absolute deviation (robust against outliers).
- Percentiles (P50, P75, P90, P95) when sample size makes them meaningful.
- Variance and standard deviation.
- Trend detection over time.
- Change-point detection for persistent shifts.
- Correlation analysis, explicitly labelled as association, not causation.

## Baselines

Each project establishes its own normal ranges; there are no universal thresholds.

Planned lifecycle: initialize, update, compare, reset, export, inspect, version. Safeguards
will prevent a single extreme observation from silently redefining normal (configurable
sigma-style guard, `statistics.baselineSafeguardSigma`).

## Cold start

New projects enter a baseline-building period:

- Measurements are collected and sample counts tracked.
- Detection remains disabled until `statistics.minimumSamples` is reached.
- Output explicitly reports `insufficient data`.
- Confidence indicators improve gradually as data accumulates.

## Anomaly labels

Findings will use precise labels:

- `Normal`
- `Unusual`
- `Significant deviation`
- `Insufficient data`
- `Confirmed regression` (requires verification or an appropriate comparison, not just an
  anomaly score)

Every anomaly will record: metric name, current observation, baseline, deviation magnitude,
detection method, observation count, reliability indicator, timestamp, relevant project state
and supporting measurements.

An anomaly is never labelled a confirmed defect.

## Configurable rules

Rules will support conditions, thresholds, windows, consecutive-occurrence requirements,
severity, cooldown periods, actions and enable/disable state. Rules are deterministic and
unit-tested, for example:

> Alert when test duration exceeds the historical P95 for three consecutive runs.

## Planned commands

```
whaleum learn status
whaleum metrics
whaleum baseline
whaleum anomalies
whaleum trends
whaleum compare
whaleum rules
whaleum history metrics
```

None of these commands are registered yet because no measurements are collected.

## Current state

The configuration schema already contains the `statistics` block
(`windowSize`, `minimumSamples`, `baselineSafeguardSigma`) and metric definitions are seeded in
the database, but no measurement collection, baselining or detection code exists.

## Statistical correctness requirements

Tests must cover empty datasets, small samples, constant values, outliers, gradual trends,
sudden changes, missing measurements and irregular sampling intervals, with known expected
results. Mathematical correctness takes priority over feature breadth.
