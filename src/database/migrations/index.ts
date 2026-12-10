import { migration001InitialCore } from './001-initial-core.js';
import { migration002MetricDefinitions } from './002-metric-definitions.js';
import { migration003ProjectGenome } from './003-project-genome.js';
import type { Migration } from '../migrator.js';

export const MIGRATIONS: readonly Migration[] = [
  migration001InitialCore,
  migration002MetricDefinitions,
  migration003ProjectGenome,
].sort((left, right) => left.version - right.version);
