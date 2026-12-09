import { z } from 'zod';

import {
  AUTOMATION_MODES,
  COLOR_MODES,
  DEFAULT_EXCLUDES,
  LOG_LEVELS,
  SCHEMA_VERSION,
} from '../../shared/constants.js';

export const DEFAULT_INDEXING = {
  maxFileSizeBytes: 5_000_000,
  concurrency: 8,
  followSymlinks: false,
};

export const DEFAULT_AUTOMATION: {
  mode: (typeof AUTOMATION_MODES)[number];
  approvedCommands: string[];
} = {
  mode: 'monitor',
  approvedCommands: [],
};

export const DEFAULT_STATISTICS = {
  windowSize: 30,
  minimumSamples: 8,
  baselineSafeguardSigma: 4,
};

export const DEFAULT_MONITORING = {
  debounceMs: 500,
  maxBatchSize: 500,
};

export const DEFAULT_LOGGING: { level: (typeof LOG_LEVELS)[number] } = {
  level: 'info',
};

export const DEFAULT_OUTPUT: { color: (typeof COLOR_MODES)[number] } = {
  color: 'auto',
};

const indexingSchema = z
  .object({
    maxFileSizeBytes: z.number().int().positive().max(500_000_000).default(5_000_000),
    concurrency: z.number().int().min(1).max(64).default(8),
    followSymlinks: z.boolean().default(false),
  })
  .strict()
  .default(DEFAULT_INDEXING);

const automationSchema = z
  .object({
    mode: z.enum(AUTOMATION_MODES).default('monitor'),
    approvedCommands: z.array(z.string().min(1)).default([]),
  })
  .strict()
  .default(DEFAULT_AUTOMATION);

const statisticsSchema = z
  .object({
    windowSize: z.number().int().min(3).max(10_000).default(30),
    minimumSamples: z.number().int().min(3).max(1_000).default(8),
    baselineSafeguardSigma: z.number().positive().max(20).default(4),
  })
  .strict()
  .default(DEFAULT_STATISTICS);

const monitoringSchema = z
  .object({
    debounceMs: z.number().int().min(0).max(60_000).default(500),
    maxBatchSize: z.number().int().min(1).max(100_000).default(500),
  })
  .strict()
  .default(DEFAULT_MONITORING);

const loggingSchema = z
  .object({
    level: z.enum(LOG_LEVELS).default('info'),
  })
  .strict()
  .default(DEFAULT_LOGGING);

const outputSchema = z
  .object({
    color: z.enum(COLOR_MODES).default('auto'),
  })
  .strict()
  .default(DEFAULT_OUTPUT);

export const projectConfigSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    projectId: z
      .string()
      .regex(/^[0-9a-f]{16}$/, 'projectId must be a 16-character lowercase hex id'),
    name: z.string().trim().min(1).max(200),
    excludes: z.array(z.string().min(1)).default([...DEFAULT_EXCLUDES]),
    indexing: indexingSchema,
    automation: automationSchema,
    statistics: statisticsSchema,
    monitoring: monitoringSchema,
    logging: loggingSchema,
    output: outputSchema,
  })
  .strict();

export const userConfigSchema = z
  .object({
    dataDir: z.string().min(1).optional(),
  })
  .strict();

export type ProjectConfig = z.infer<typeof projectConfigSchema>;
export type UserConfig = z.infer<typeof userConfigSchema>;

export interface ProjectConfigInput {
  projectId: string;
  name: string;
}

export function createDefaultProjectConfig(input: ProjectConfigInput): ProjectConfig {
  return projectConfigSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    projectId: input.projectId,
    name: input.name,
  });
}

export interface ConfigIssue {
  path: string;
  message: string;
}

export function validateConfigSemantics(config: ProjectConfig): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  for (const [index, pattern] of config.excludes.entries()) {
    if (pattern.includes('\0')) {
      issues.push({
        path: `excludes.${index}`,
        message: 'exclude patterns must not contain null bytes',
      });
    }
  }
  if (config.statistics.minimumSamples > config.statistics.windowSize) {
    issues.push({
      path: 'statistics.minimumSamples',
      message: 'minimumSamples must not exceed windowSize',
    });
  }
  return issues;
}
