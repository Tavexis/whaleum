import { rm, rmdir, stat } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

import {
  type Environment,
  resolveProjectStoragePaths,
  resolveUserStoragePaths,
} from '../core/configuration/paths.js';
import {
  readProjectConfigIfExists,
  readUserConfig,
  saveProjectConfig,
} from '../core/configuration/load.js';
import { createDefaultProjectConfig, type ProjectConfig } from '../core/configuration/schema.js';
import { probeGit, type GitProbe } from '../core/git/probe.js';
import { createLogger } from '../core/logging/logger.js';
import { scanProject, type ScanSummary } from '../core/genome/scanner.js';
import { indexGenome, type GenomeIndexSummary } from '../core/genome/parsing/indexer.js';
import { MIGRATIONS } from '../database/migrations/index.js';
import { migrate } from '../database/migrator.js';
import { WhaleumDatabase } from '../database/connection.js';
import { EventRepository } from '../database/repositories/events.js';
import { ProjectRepository, type ProjectRecord } from '../database/repositories/projects.js';
import { AlreadyInitializedError, IoError, UnsupportedError } from '../shared/errors.js';
import {
  ensureDirectory,
  projectIdForRoot,
  readJsonFile,
  realpathOrResolve,
} from '../shared/utils/fs.js';
import { nowIso } from '../shared/utils/time.js';

export interface InitializeProjectOptions {
  root: string;
  name?: string;
  env?: Environment;
  verbose?: boolean;
}

export interface InitializeProjectResult {
  root: string;
  config: ProjectConfig;
  configPath: string;
  dataDir: string;
  databasePath: string;
  project: ProjectRecord;
  git: GitProbe;
  scan: ScanSummary;
  genome: GenomeIndexSummary | null;
  genomeWarning: string | null;
}

export async function initializeProject(
  options: InitializeProjectOptions,
): Promise<InitializeProjectResult> {
  const env = options.env ?? process.env;
  const root = await realpathOrResolve(resolve(options.root));
  let rootInfo;
  try {
    rootInfo = await stat(root);
  } catch (error) {
    throw new IoError(`Project root '${root}' does not exist.`, {
      cause: error,
      details: { root },
    });
  }
  if (!rootInfo.isDirectory()) {
    throw new IoError(`Project root '${root}' is not a directory.`, { details: { root } });
  }

  const existingConfig = await readProjectConfigIfExists(root);
  if (existingConfig !== null) {
    throw new AlreadyInitializedError(`Whaleum is already initialized in '${root}'.`, {
      details: {
        configPath: resolveProjectStoragePaths(root, existingConfig.projectId, '')
          .projectConfigPath,
      },
      hint: `Use 'whaleum inspect' or edit the existing configuration instead.`,
    });
  }

  const userConfig = await readUserConfig(env);
  const storage = resolveUserStoragePaths(userConfig, env, root);
  const projectId = projectIdForRoot(root);
  const paths = resolveProjectStoragePaths(root, projectId, storage.dataDir);
  const name = options.name?.trim() || (await deriveProjectName(root));
  const config = createDefaultProjectConfig({ projectId, name });
  const configPath = await saveProjectConfig(root, config);

  await ensureDirectory(paths.projectDataDir);
  const logger = await createLogger({
    level: options.verbose ? 'debug' : config.logging.level,
    filePath: paths.logPath,
    stderr: options.verbose === true,
  });

  let database: WhaleumDatabase | null = null;
  try {
    database = await WhaleumDatabase.open(paths.databasePath);
    migrate(database, MIGRATIONS);
    const projectRepository = new ProjectRepository(database);
    const events = new EventRepository(database);
    const git = await probeGit(root);
    const project = projectRepository.upsert({
      id: projectId,
      name,
      rootPath: root,
      gitBranch: git.info?.branch ?? null,
      gitCommit: git.info?.commit ?? null,
      timestamp: nowIso(),
    });

    const scan = await scanProject({
      root,
      projectId,
      config,
      database,
      git,
      logger,
      trigger: 'init',
      dataDir: storage.dataDir,
    });

    let genome: GenomeIndexSummary | null = null;
    let genomeWarning: string | null = null;
    try {
      genome = await indexGenome({
        root,
        projectId,
        database,
        mode: 'full',
        logger,
      });
    } catch (error) {
      if (error instanceof UnsupportedError) {
        genomeWarning = `Semantic indexing skipped: ${error.message}. Run 'whaleum doctor' for details.`;
        logger.warn({ err: error }, 'genome indexing unavailable during init');
      } else {
        throw error;
      }
    }

    events.record({
      projectId,
      type: 'project.initialized',
      metadata: { name, version: 1 },
      result: 'success',
    });

    const projectAfterScan = projectRepository.getById(projectId) ?? project;

    return {
      root,
      config,
      configPath,
      dataDir: storage.dataDir,
      databasePath: paths.databasePath,
      project: projectAfterScan,
      git,
      scan,
      genome,
      genomeWarning,
    };
  } catch (error) {
    database?.close();
    // Roll back the configuration created by this command so init can be retried cleanly.
    await rm(configPath, { force: true }).catch(() => undefined);
    await rmdir(paths.projectConfigDir).catch(() => undefined);
    throw error;
  } finally {
    database?.close();
  }
}

async function deriveProjectName(root: string): Promise<string> {
  try {
    const packageJson = await readJsonFile(join(root, 'package.json'));
    if (
      packageJson !== null &&
      typeof packageJson === 'object' &&
      !Array.isArray(packageJson) &&
      'name' in packageJson &&
      typeof packageJson.name === 'string' &&
      packageJson.name.trim().length > 0
    ) {
      return packageJson.name.trim();
    }
  } catch {
    // Fall back to the directory name when a manifest cannot be read.
  }
  return basename(root);
}
