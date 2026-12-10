import { access, constants as fsConstants } from 'node:fs/promises';

import { resolve } from 'node:path';

import ignore from 'ignore';

import {
  type Environment,
  findProjectRoot,
  resolveProjectConfigPath,
  resolveProjectStoragePaths,
  resolveUserStoragePaths,
} from '../core/configuration/paths.js';
import { readProjectConfigIfExists, readUserConfig } from '../core/configuration/load.js';
import type { ProjectConfig } from '../core/configuration/schema.js';
import { probeGit } from '../core/git/probe.js';
import { LANGUAGE_ADAPTERS } from '../core/genome/languages.js';
import { getParserRuntimeStatus } from '../core/genome/parsing/runtime.js';
import { WhaleumDatabase } from '../database/connection.js';
import { MIGRATIONS } from '../database/migrations/index.js';
import { MINIMUM_NODE_VERSION } from '../shared/constants.js';
import type { UserConfig } from '../core/configuration/schema.js';
import { pathExists } from '../shared/utils/fs.js';

export type CheckStatus = 'pass' | 'warn' | 'fail' | 'info';

export interface DoctorCheck {
  id: string;
  label: string;
  status: CheckStatus;
  message: string;
  details?: unknown;
}

export interface DoctorResult {
  root: string;
  checks: DoctorCheck[];
  summary: { pass: number; warn: number; fail: number; info: number };
  healthy: boolean;
}

export interface DoctorOptions {
  root?: string;
  cwd?: string;
  env?: Environment;
  verbose?: boolean;
}

function nodeVersionSupported(): boolean {
  const [majorText, minorText] = process.versions.node.split('.');
  const major = Number(majorText);
  const minor = Number(minorText);
  return (
    major > MINIMUM_NODE_VERSION.major ||
    (major === MINIMUM_NODE_VERSION.major && minor >= MINIMUM_NODE_VERSION.minor)
  );
}

async function writable(path: string): Promise<boolean> {
  try {
    await access(path, fsConstants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export async function runDoctor(options: DoctorOptions = {}): Promise<DoctorResult> {
  const env = options.env ?? process.env;
  const start = resolve(options.root ?? options.cwd ?? process.cwd());
  const root = (await findProjectRoot(start)) ?? start;
  const checks: DoctorCheck[] = [];
  const add = (
    id: string,
    label: string,
    status: CheckStatus,
    message: string,
    details?: unknown,
  ): void => {
    checks.push(
      details === undefined
        ? { id, label, status, message }
        : { id, label, status, message, details },
    );
  };

  add(
    'node-version',
    'Node.js version',
    nodeVersionSupported() ? 'pass' : 'fail',
    nodeVersionSupported()
      ? `${process.versions.node} satisfies >= ${MINIMUM_NODE_VERSION.major}.${MINIMUM_NODE_VERSION.minor}`
      : `${process.versions.node} is too old; require >= ${MINIMUM_NODE_VERSION.major}.${MINIMUM_NODE_VERSION.minor}`,
  );
  add(
    'platform',
    'Platform',
    process.platform === 'linux' ? 'pass' : 'warn',
    process.platform === 'linux'
      ? 'Linux is the primary supported platform.'
      : `Running on ${process.platform}; Linux is the primary supported platform.`,
  );

  const git = await probeGit(root);
  add(
    'git',
    'Git integration',
    git.available ? 'pass' : 'warn',
    git.available
      ? (git.version ?? 'Git is available.')
      : 'Git is not available; Git-dependent features will be unavailable.',
  );

  add('sqlite', 'SQLite runtime', 'pass', 'The Node.js built-in SQLite runtime is available.');

  let config: ProjectConfig | null = null;
  const configPath = resolveProjectConfigPath(root);
  try {
    config = await readProjectConfigIfExists(root);
    if (config === null) {
      add(
        'project-config',
        'Project configuration',
        'fail',
        `No Whaleum configuration found at '${configPath}'.`,
        { configPath },
      );
    } else {
      add(
        'project-config',
        'Project configuration',
        'pass',
        `Configuration is valid at '${configPath}'.`,
      );
      try {
        ignore().add(config.excludes);
        add('ignore-rules', 'Ignore rules', 'pass', 'Ignore rules have valid syntax.');
      } catch (error) {
        add(
          'ignore-rules',
          'Ignore rules',
          'fail',
          `Invalid ignore rules: ${(error as Error).message}`,
        );
      }
    }
  } catch (error) {
    add(
      'project-config',
      'Project configuration',
      'fail',
      `Configuration could not be loaded: ${(error as Error).message}`,
    );
  }

  if (config !== null) {
    let userConfig: UserConfig = {};
    try {
      userConfig = await readUserConfig(env);
      add('user-config', 'User configuration', 'pass', 'User configuration is valid or absent.');
    } catch (error) {
      add(
        'user-config',
        'User configuration',
        'fail',
        `User configuration is invalid: ${(error as Error).message}`,
      );
    }
    const storage = resolveUserStoragePaths(userConfig, env, root);
    const paths = resolveProjectStoragePaths(root, config.projectId, storage.dataDir);

    add(
      'project-writable',
      'Project directory',
      (await writable(root)) ? 'pass' : 'fail',
      (await writable(root))
        ? 'The project root is accessible.'
        : 'The project root is not accessible.',
    );
    add(
      'data-writable',
      'Whaleum data directory',
      (await writable(storage.dataDir)) ? 'pass' : 'fail',
      (await writable(storage.dataDir))
        ? 'The Whaleum data directory is accessible.'
        : `The Whaleum data directory is missing or not writable: '${storage.dataDir}'.`,
      { dataDir: storage.dataDir },
    );

    if (!(await pathExists(paths.databasePath))) {
      add('database', 'Database', 'fail', `The database is missing at '${paths.databasePath}'.`, {
        databasePath: paths.databasePath,
      });
    } else {
      let database: WhaleumDatabase | null = null;
      try {
        database = await WhaleumDatabase.open(paths.databasePath);
        const integrity = database.integrityCheck();
        const version = database.getSchemaVersion();
        const latestVersion = MIGRATIONS.at(-1)?.version ?? 0;
        if (integrity.length === 0 || integrity[0] !== 'ok') {
          add(
            'database-integrity',
            'Database integrity',
            'fail',
            'SQLite integrity check failed.',
            {
              integrity,
            },
          );
        } else {
          add('database-integrity', 'Database integrity', 'pass', 'SQLite integrity check passed.');
        }
        add(
          'database-schema',
          'Database schema',
          version === latestVersion ? 'pass' : version < latestVersion ? 'warn' : 'fail',
          version === latestVersion
            ? `Schema version ${version} is current.`
            : version < latestVersion
              ? `Schema version ${version} is behind ${latestVersion}; run a command that opens the database to migrate.`
              : `Schema version ${version} is newer than supported version ${latestVersion}.`,
          { version, latestVersion },
        );
      } catch (error) {
        add(
          'database',
          'Database',
          'fail',
          `Database could not be opened: ${(error as Error).message}`,
          {
            databasePath: paths.databasePath,
          },
        );
      } finally {
        database?.close();
      }
    }

    const parserStatus = getParserRuntimeStatus();
    const availableParsers = parserStatus.grammars.filter((g) => g.available).length;
    const syntaxLanguages = LANGUAGE_ADAPTERS.filter((a) => a.analysisLevel === 'syntax').length;
    
    add(
      'symbol-parsers',
      'Symbol parsers',
      parserStatus.available ? 'pass' : availableParsers > 0 ? 'warn' : 'info',
      parserStatus.available
        ? `Tree-sitter runtime (${parserStatus.runtimeVersion}) and all ${syntaxLanguages} syntax grammars are available.`
        : parserStatus.reason ?? 'Parser runtime is not fully available.',
      parserStatus,
    );
    add(
      'automation',
      'Automation',
      'info',
      config.automation.mode === 'manual'
        ? 'Automation mode is manual.'
        : `Automation mode is '${config.automation.mode}'; no background monitor process is running.`,
    );
  } else {
    add(
      'database',
      'Database',
      'fail',
      'Skipped because the project configuration is unavailable.',
    );
  }

  const summary = {
    pass: checks.filter((check) => check.status === 'pass').length,
    warn: checks.filter((check) => check.status === 'warn').length,
    fail: checks.filter((check) => check.status === 'fail').length,
    info: checks.filter((check) => check.status === 'info').length,
  };

  return { root, checks, summary, healthy: summary.fail === 0 };
}
