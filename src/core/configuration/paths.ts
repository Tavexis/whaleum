import { homedir } from 'node:os';
import { access } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';

import {
  DATABASE_FILENAME,
  LOG_FILENAME,
  PROJECT_CONFIG_FILENAME,
  PROJECT_METADATA_DIR,
} from '../../shared/constants.js';
import type { UserConfig } from './schema.js';

export type Environment = Readonly<Record<string, string | undefined>>;

export interface UserStoragePaths {
  userConfigPath: string;
  dataDir: string;
  logDir: string;
}

export interface ProjectStoragePaths {
  projectConfigDir: string;
  projectConfigPath: string;
  projectDataDir: string;
  databasePath: string;
  logPath: string;
}

function homeDirectory(env: Environment): string {
  return env.HOME && env.HOME.length > 0 ? env.HOME : homedir();
}

function expandHome(path: string, env: Environment): string {
  const home = homeDirectory(env);
  if (path === '~') {
    return home;
  }
  if (path.startsWith('~/')) {
    return join(home, path.slice(2));
  }
  return path;
}

export function resolveUserConfigPath(env: Environment = process.env): string {
  const configHome =
    env.XDG_CONFIG_HOME && env.XDG_CONFIG_HOME.length > 0
      ? env.XDG_CONFIG_HOME
      : join(homeDirectory(env), '.config');
  return join(configHome, 'whaleum', 'config.json');
}

export function resolveDataDir(
  userConfig: UserConfig,
  env: Environment = process.env,
  cwd = process.cwd(),
): string {
  const configured = env.WHALEUM_DATA_DIR?.trim() || userConfig.dataDir?.trim();
  if (configured) {
    const expanded = expandHome(configured, env);
    return isAbsolute(expanded) ? expanded : resolve(cwd, expanded);
  }
  const dataHome =
    env.XDG_DATA_HOME && env.XDG_DATA_HOME.length > 0
      ? env.XDG_DATA_HOME
      : join(homeDirectory(env), '.local', 'share');
  return join(dataHome, 'whaleum');
}

export function resolveUserStoragePaths(
  userConfig: UserConfig,
  env: Environment = process.env,
  cwd = process.cwd(),
): UserStoragePaths {
  const dataDir = resolveDataDir(userConfig, env, cwd);
  return {
    userConfigPath: resolveUserConfigPath(env),
    dataDir,
    logDir: join(dataDir, 'logs'),
  };
}

export function resolveProjectStoragePaths(
  root: string,
  projectId: string,
  dataDir: string,
): ProjectStoragePaths {
  const projectConfigDir = resolveProjectConfigDir(root);
  const projectDataDir = join(dataDir, 'projects', projectId);
  return {
    projectConfigDir,
    projectConfigPath: resolveProjectConfigPath(root),
    projectDataDir,
    databasePath: join(projectDataDir, DATABASE_FILENAME),
    logPath: join(projectDataDir, LOG_FILENAME),
  };
}

export function resolveProjectConfigDir(root: string): string {
  return join(root, PROJECT_METADATA_DIR);
}

export function resolveProjectConfigPath(root: string): string {
  return join(resolveProjectConfigDir(root), PROJECT_CONFIG_FILENAME);
}

export async function findProjectRoot(startDirectory: string): Promise<string | null> {
  let current = resolve(startDirectory);
  for (;;) {
    if (await fileExists(resolveProjectConfigPath(current))) {
      return current;
    }
    const parent = dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}
