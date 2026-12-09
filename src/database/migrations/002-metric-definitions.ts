import type { Migration } from '../migrator.js';

const definitions = [
  [
    'build_duration_ms',
    'Build duration',
    'ms',
    'Time spent executing the configured build command.',
    'lower',
  ],
  [
    'test_duration_ms',
    'Test duration',
    'ms',
    'Time spent executing the configured test command.',
    'lower',
  ],
  [
    'test_failure_count',
    'Test failure count',
    'tests',
    'Number of reported failing tests in a test run.',
    'lower',
  ],
  ['test_count', 'Test count', 'tests', 'Number of reported tests in a test run.', 'neutral'],
  [
    'lint_duration_ms',
    'Lint duration',
    'ms',
    'Time spent executing the configured lint command.',
    'lower',
  ],
  ['file_count', 'File count', 'files', 'Number of indexed files in the project.', 'neutral'],
  ['total_bytes', 'Total bytes', 'bytes', 'Total size of indexed files.', 'neutral'],
  [
    'lines_of_code',
    'Lines of code',
    'lines',
    'Count of non-blank source lines where available.',
    'neutral',
  ],
  [
    'cyclomatic_complexity_avg',
    'Average cyclomatic complexity',
    'score',
    'Average cyclomatic complexity across supported functions.',
    'lower',
  ],
  [
    'memory_usage_bytes',
    'Memory usage',
    'bytes',
    'Peak or reported memory usage for a measured run.',
    'lower',
  ],
  ['startup_time_ms', 'Startup time', 'ms', 'Measured application startup duration.', 'lower'],
  [
    'request_latency_p95_ms',
    'Request latency P95',
    'ms',
    '95th percentile request latency for a measured workload.',
    'lower',
  ],
] as const;

const values = definitions
  .map(
    ([key, name, unit, description, direction]) =>
      `('${key}', '${name}', '${unit}', '${description.replaceAll("'", "''")}', '${direction}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`,
  )
  .join(',\n  ');

export const migration002MetricDefinitions: Migration = {
  version: 2,
  name: 'seed-metric-definitions',
  sql: `
INSERT INTO metric_definitions (key, name, unit, description, direction, created_at)
VALUES
  ${values}
ON CONFLICT(key) DO NOTHING;
`,
};
