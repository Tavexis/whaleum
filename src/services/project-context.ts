import { resolve } from 'node:path';

import {
  type Environment,
  findProjectRoot,
  resolveProjectStoragePaths,
  resolveUserStoragePaths,
  type ProjectStoragePaths,
} from '../core/configuration/paths.js';
import { loadProjectConfig, readUserConfig } from '../core/configuration/load.js';
import type { ProjectConfig, UserConfig } from '../core/configuration/schema.js';
import { type AppLogger, createLogger } from '../core/logging/logger.js';
import { MIGRATIONS } from '../database/migrations/index.js';
import { migrate } from '../database/migrator.js';
import { WhaleumDatabase } from '../database/connection.js';
import { EventRepository } from '../database/repositories/events.js';
import { FileRepository } from '../database/repositories/files.js';
import { IndexingJobRepository } from '../database/repositories/indexing-jobs.js';
import { ProjectRepository } from '../database/repositories/projects.js';
import { DependencyRepository } from '../database/repositories/dependencies.js';
import { ParseStateRepository } from '../database/repositories/parse-state.js';
import { SymbolRepository } from '../database/repositories/symbols.js';
import { NotInitializedError } from '../shared/errors.js';
import { pathExists } from '../shared/utils/fs.js';

export interface ProjectRepositories {
  projects: ProjectRepository;
  files: FileRepository;
  events: EventRepository;
  indexingJobs: IndexingJobRepository;
  symbols: SymbolRepository;
  dependencies: DependencyRepository;
  parseStates: ParseStateRepository;
}

export interface ProjectContext {
  root: string;
  config: ProjectConfig;
  userConfig: UserConfig;
  paths: ProjectStoragePaths;
  dataDir: string;
  database: WhaleumDatabase;
  repositories: ProjectRepositories;
  logger: AppLogger;
  close(): void;
}

export interface OpenProjectOptions {
  root?: string;
  cwd?: string;
  env?: Environment;
  verbose?: boolean;
}

export async function resolveExistingProjectRoot(options: OpenProjectOptions): Promise<string> {
  const start = resolve(options.root ?? options.cwd ?? process.cwd());
  const root = await findProjectRoot(start);
  if (root === null) {
    throw new NotInitializedError(`No Whaleum project configuration was found from '${start}'.`, {
      details: { startDirectory: start },
    });
  }
  return root;
}

export async function openProjectContext(
  options: OpenProjectOptions = {},
): Promise<ProjectContext> {
  const env = options.env ?? process.env;
  const root = await resolveExistingProjectRoot(options);
  const config = await loadProjectConfig(root);
  const userConfig = await readUserConfig(env);
  const storage = resolveUserStoragePaths(userConfig, env, root);
  const paths = resolveProjectStoragePaths(root, config.projectId, storage.dataDir);

  if (!(await pathExists(paths.databasePath))) {
    throw new NotInitializedError(
      `The Whaleum database for '${config.name}' is missing at '${paths.databasePath}'.`,
      {
        details: { databasePath: paths.databasePath, projectId: config.projectId },
        hint: `Run 'whaleum init' again after removing '${root}/.whaleum/config.json'.`,
      },
    );
  }

  const logger = await createLogger({
    level: options.verbose ? 'debug' : config.logging.level,
    filePath: paths.logPath,
    stderr: options.verbose === true,
  });

  const database = await WhaleumDatabase.open(paths.databasePath);
  try {
    migrate(database, MIGRATIONS);
  } catch (error) {
    database.close();
    throw error;
  }

  const repositories: ProjectRepositories = {
    projects: new ProjectRepository(database),
    files: new FileRepository(database),
    events: new EventRepository(database),
    indexingJobs: new IndexingJobRepository(database),
    symbols: new SymbolRepository(database),
    dependencies: new DependencyRepository(database),
    parseStates: new ParseStateRepository(database),
  };

  return {
    root,
    config,
    userConfig,
    paths,
    dataDir: storage.dataDir,
    database,
    repositories,
    logger,
    close(): void {
      database.close();
    },
  };
}
