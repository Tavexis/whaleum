import { readFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import type { ZodError } from 'zod';
import { ConfigError } from '../../shared/errors.js';
import {
  ensureDirectory,
  pathExists,
  readJsonFile,
  writeJsonAtomic,
} from '../../shared/utils/fs.js';
import {
  type ConfigIssue,
  type ProjectConfig,
  type UserConfig,
  projectConfigSchema,
  userConfigSchema,
  validateConfigSemantics,
} from './schema.js';
import {
  type Environment,
  resolveProjectConfigDir,
  resolveProjectConfigPath,
  resolveUserConfigPath,
} from './paths.js';

function formatIssues(error: ZodError): ConfigIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.join('.') : '(root)',
    message: issue.message,
  }));
}

export function parseProjectConfig(value: unknown, sourceLabel: string): ProjectConfig {
  const result = projectConfigSchema.safeParse(value);
  if (!result.success) {
    throw new ConfigError(`Invalid Whaleum configuration in ${sourceLabel}.`, {
      details: { issues: formatIssues(result.error) },
      hint: 'Fix the reported fields or remove the file and run `whaleum init` again.',
    });
  }
  const semanticIssues = validateConfigSemantics(result.data);
  if (semanticIssues.length > 0) {
    throw new ConfigError(`Whaleum configuration in ${sourceLabel} is inconsistent.`, {
      details: { issues: semanticIssues },
    });
  }
  return result.data;
}

export function parseUserConfig(value: unknown, sourceLabel: string): UserConfig {
  const result = userConfigSchema.safeParse(value);
  if (!result.success) {
    throw new ConfigError(`Invalid Whaleum user configuration in ${sourceLabel}.`, {
      details: { issues: formatIssues(result.error) },
    });
  }
  return result.data;
}

export async function readProjectConfigIfExists(root: string): Promise<ProjectConfig | null> {
  const projectConfigPath = resolveProjectConfigPath(root);
  if (!(await pathExists(projectConfigPath))) {
    return null;
  }
  let text: string;
  try {
    text = await readFile(projectConfigPath, 'utf8');
  } catch (error) {
    throw new ConfigError(`Could not read ${projectConfigPath}: ${(error as Error).message}`, {
      cause: error,
    });
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch (error) {
    throw new ConfigError(`Invalid JSON in ${projectConfigPath}: ${(error as Error).message}`, {
      cause: error,
    });
  }
  return parseProjectConfig(parsed, projectConfigPath);
}

export async function loadProjectConfig(root: string): Promise<ProjectConfig> {
  const config = await readProjectConfigIfExists(root);
  if (config === null) {
    throw new ConfigError(`Whaleum is not initialized in '${root}'.`, {
      details: { configPath: resolveProjectConfigPath(root) },
      hint: `Run 'whaleum init' in the project root.`,
    });
  }
  return config;
}

export async function saveProjectConfig(root: string, config: ProjectConfig): Promise<string> {
  const projectConfigDir = resolveProjectConfigDir(root);
  const projectConfigPath = resolveProjectConfigPath(root);
  await ensureDirectory(projectConfigDir);
  await writeJsonAtomic(projectConfigPath, config);
  return projectConfigPath;
}

export async function readUserConfig(env: Environment = process.env): Promise<UserConfig> {
  const path = resolveUserConfigPath(env);
  const value = await readJsonFile(path);
  if (value === null) {
    return {};
  }
  return parseUserConfig(value, path);
}

export async function writeUserConfig(
  config: UserConfig,
  env: Environment = process.env,
): Promise<string> {
  const path = resolveUserConfigPath(env);
  await ensureDirectory(dirname(path));
  await writeJsonAtomic(path, config);
  return path;
}

export async function backupProjectConfig(
  root: string,
  config: ProjectConfig,
  timestamp: string,
): Promise<string> {
  const projectConfigPath = resolveProjectConfigPath(root);
  const backupPath = `${projectConfigPath}.backup-${timestamp}`;
  await ensureDirectory(resolveProjectConfigDir(root));
  await writeJsonAtomic(backupPath, config);
  return backupPath;
}
