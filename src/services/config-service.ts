import { spawn } from 'node:child_process';

import {
  type Environment,
  resolveProjectConfigPath,
  resolveProjectStoragePaths,
  resolveUserConfigPath,
  resolveUserStoragePaths,
} from '../core/configuration/paths.js';
import {
  backupProjectConfig,
  loadProjectConfig,
  readUserConfig,
  saveProjectConfig,
} from '../core/configuration/load.js';
import { createDefaultProjectConfig, type ProjectConfig } from '../core/configuration/schema.js';
import { UsageError, ValidationError } from '../shared/errors.js';
import { timestampForFilename } from '../shared/utils/time.js';
import { type OpenProjectOptions, resolveExistingProjectRoot } from './project-context.js';

export interface ConfigView {
  root: string;
  configPath: string;
  userConfigPath: string;
  dataDir: string;
  databasePath: string;
  config: ProjectConfig;
  userConfig: unknown;
}

export async function getConfigView(options: OpenProjectOptions = {}): Promise<ConfigView> {
  const env = options.env ?? process.env;
  const root = await resolveExistingProjectRoot(options);
  const config = await loadProjectConfig(root);
  const userConfig = await readUserConfig(env);
  const storage = resolveUserStoragePaths(userConfig, env, root);
  const paths = resolveProjectStoragePaths(root, config.projectId, storage.dataDir);
  return {
    root,
    configPath: resolveProjectConfigPath(root),
    userConfigPath: resolveUserConfigPath(env),
    dataDir: storage.dataDir,
    databasePath: paths.databasePath,
    config,
    userConfig,
  };
}

export interface ConfigValidationResult {
  valid: boolean;
  root: string;
  configPath: string;
  config: ProjectConfig;
}

export async function validateProjectConfiguration(
  options: OpenProjectOptions = {},
): Promise<ConfigValidationResult> {
  const root = await resolveExistingProjectRoot(options);
  const config = await loadProjectConfig(root);
  return { valid: true, root, configPath: resolveProjectConfigPath(root), config };
}

export interface ConfigResetResult {
  root: string;
  configPath: string;
  backupPath: string;
  config: ProjectConfig;
}

export async function resetProjectConfiguration(
  options: OpenProjectOptions = {},
): Promise<ConfigResetResult> {
  const root = await resolveExistingProjectRoot(options);
  const current = await loadProjectConfig(root);
  const backupPath = await backupProjectConfig(root, current, timestampForFilename());
  const next = createDefaultProjectConfig({
    projectId: current.projectId,
    name: current.name,
  });
  const configPath = await saveProjectConfig(root, next);
  return { root, configPath, backupPath, config: next };
}

export interface ConfigEditResult {
  root: string;
  configPath: string;
  backupPath: string;
  config: ProjectConfig;
}

export interface EditConfigOptions extends OpenProjectOptions {
  env?: Environment;
  json?: boolean;
}

export async function editProjectConfiguration(
  options: EditConfigOptions = {},
): Promise<ConfigEditResult> {
  if (options.json === true) {
    throw new UsageError('`config edit` is interactive and cannot be combined with --json.');
  }
  const root = await resolveExistingProjectRoot(options);
  const current = await loadProjectConfig(root);
  const configPath = resolveProjectConfigPath(root);
  const backupPath = await backupProjectConfig(root, current, timestampForFilename());
  const editor =
    options.env?.VISUAL?.trim() ||
    options.env?.EDITOR?.trim() ||
    process.env.VISUAL?.trim() ||
    process.env.EDITOR?.trim();
  if (!editor) {
    throw new UsageError('No editor is configured. Set VISUAL or EDITOR and retry.', {
      hint: 'Example: EDITOR=nano whaleum config edit',
    });
  }

  const [command, ...args] = editor.split(/\s+/).filter(Boolean);
  if (!command) {
    throw new UsageError('The configured editor command is empty.');
  }

  await new Promise<void>((resolvePromise, rejectPromise) => {
    const child = spawn(command, [...args, configPath], { stdio: 'inherit' });
    child.on('error', (error) => {
      rejectPromise(
        new UsageError(`Could not start editor '${command}'.`, {
          cause: error,
          hint: 'Set VISUAL or EDITOR to an installed editor.',
        }),
      );
    });
    child.on('exit', (code, signal) => {
      if (code === 0) {
        resolvePromise();
        return;
      }
      rejectPromise(
        new ValidationError(
          signal
            ? `Editor exited with signal ${signal}.`
            : `Editor exited with code ${code ?? 'unknown'}.`,
        ),
      );
    });
  });

  try {
    const config = await loadProjectConfig(root);
    return { root, configPath, backupPath, config };
  } catch (error) {
    throw new ValidationError(
      `The edited configuration is invalid. A backup is available at '${backupPath}'.`,
      { cause: error, details: { configPath, backupPath } },
    );
  }
}
