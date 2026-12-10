import { openProjectContext } from './project-context.js';
import { indexGenome, type GenomeIndexMode, type GenomeIndexSummary } from '../core/genome/parsing/indexer.js';
import { NotInitializedError, UnsupportedError } from '../shared/errors.js';
import { resolve } from 'node:path';
import { findProjectRoot } from '../core/configuration/paths.js';

export interface IndexServiceOptions {
  root?: string;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  verbose?: boolean;
  mode: GenomeIndexMode;
}

export interface IndexServiceResult {
  projectId: string;
  projectName: string;
  root: string;
  genome: GenomeIndexSummary | null;
  genomeWarning: string | null;
}

export async function indexGenomeService(
  options: IndexServiceOptions,
): Promise<IndexServiceResult> {
  const root = await resolveProjectRoot(options);
  const context = await openProjectContext({
    root,
    env: options.env,
    verbose: options.verbose,
  });

  try {
    const genome = await indexGenome({
      root,
      projectId: context.config.projectId,
      database: context.database,
      mode: options.mode,
      logger: context.logger,
    });
    return {
      projectId: context.config.projectId,
      projectName: context.config.name,
      root,
      genome,
      genomeWarning: null,
    };
  } catch (err: unknown) {
    const error = err as Error;
    if (error instanceof UnsupportedError) {
      const warning = `Semantic indexing skipped: ${error.message}. Run 'whaleum doctor' for details.`;
      context.logger.warn({ err: error }, 'genome indexing unavailable');
      return {
        projectId: context.config.projectId,
        projectName: context.config.name,
        root,
        genome: null,
        genomeWarning: warning,
      };
    }
    throw error;
  } finally {
    context.close();
  }
}

async function resolveProjectRoot(options: IndexServiceOptions): Promise<string> {
  const start = options.root ?? options.cwd ?? process.cwd();
  const resolved = await findProjectRoot(resolve(start));
  if (resolved === null) {
    throw new NotInitializedError(`No Whaleum project configuration was found from '${start}'.`, {
      details: { startDirectory: start },
    });
  }
  return resolved;
}