import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  cleanupProject,
  createSampleProject,
  createTempDirectory,
  parseJson,
  removeDirectory,
  runCli,
  type SampleProject,
} from '../helpers/cli.js';

const execFileAsync = promisify(execFile);

interface Envelope<T> {
  ok: boolean;
  command: string;
  data: T;
  error?: { code: string; message: string };
}

interface InitData {
  root: string;
  configPath: string;
  databasePath: string;
  scan: {
    filesIndexed: number;
    languages: Array<{ name: string }>;
    warnings: string[];
  };
  project: { lastScanAt: string | null };
}

interface InspectData {
  totals: { files: number };
  languages: Array<{ name: string }>;
  structure: {
    manifests: string[];
    sourceDirectories: string[];
    testDirectories: string[];
  };
  frameworks: Array<{ name: string }>;
  analysis: { inventory: string; symbols: string };
  genome: {
    symbolsTotal: number;
    dependenciesTotal: number;
    parseStatus: { parsed: number; unsupported: number; failed: number };
    languages: Array<{ name: string; files: number; parsed: number; unsupported: number; failed: number; symbols: number; dependencies: number }>;
  };
}

interface StatusData {
  database: { schemaVersion: number; integrity: string[] };
  inventory: { files: number };
  indexing: { symbolIndex: string };
  warnings: string[];
  genome: {
    symbols: number;
    dependencies: { total: number };
    parseStatus: { parsed: number; unsupported: number; failed: number };
  };
}

interface DoctorData {
  healthy: boolean;
  checks: Array<{ id: string; status: string }>;
  summary: { pass: number; fail: number };
}

interface ConfigData {
  config: {
    projectId: string;
    name: string;
    indexing: { concurrency: number };
    automation: { mode: string };
  };
  configPath: string;
}

interface ResetData {
  backupPath: string;
  configPath: string;
}

describe('Whaleum CLI integration', () => {
  let project: SampleProject;

  beforeAll(async () => {
    project = await createSampleProject();
    const result = await runCli(['init', '--root', project.root, '--json'], {
      env: project.env,
      cwd: project.root,
    });
    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
  });

  afterAll(async () => {
    await cleanupProject(project);
  });

  it('initializes a project and records an inventory with real data', async () => {
    const result = await runCli(['inspect', '--root', project.root, '--json'], {
      env: project.env,
      cwd: project.root,
    });
    expect(result.code).toBe(0);
    const envelope = parseJson<Envelope<InspectData>>(result.stdout);
    expect(envelope.ok).toBe(true);
    expect(envelope.data.totals.files).toBeGreaterThanOrEqual(7);
    expect(envelope.data.languages.map((language) => language.name)).toContain('TypeScript');
    expect(envelope.data.structure.manifests).toContain('package.json');
    expect(envelope.data.structure.sourceDirectories).toContain('src');
    expect(envelope.data.structure.testDirectories).toContain('tests');
    expect(envelope.data.frameworks.map((framework) => framework.name)).toContain('React');
    expect(envelope.data.analysis.inventory).toBe('complete');
    expect(envelope.data.analysis.symbols).toBe('syntax');
    expect(envelope.data.genome.symbolsTotal).toBeGreaterThanOrEqual(0);
  });

  it('finds the project when invoked from a subdirectory', async () => {
    const result = await runCli(['status', '--root', join(project.root, 'src'), '--json'], {
      env: project.env,
      cwd: project.root,
    });
    expect(result.code).toBe(0);
    const envelope = parseJson<Envelope<StatusData>>(result.stdout);
    expect(envelope.data.inventory.files).toBeGreaterThan(0);
  });

  it('reports database and inventory status honestly', async () => {
    const result = await runCli(['status', '--root', project.root, '--json'], {
      env: project.env,
      cwd: project.root,
    });
    expect(result.code).toBe(0);
    const envelope = parseJson<Envelope<StatusData>>(result.stdout);
    expect(envelope.data.database.schemaVersion).toBe(3);
    expect(envelope.data.database.integrity).toEqual(['ok']);
    expect(envelope.data.indexing.symbolIndex).toBe('syntax');
    expect(envelope.data.genome.symbols).toBeGreaterThanOrEqual(0);
  });

  it('passes project diagnostics', async () => {
    const result = await runCli(['doctor', '--root', project.root, '--json'], {
      env: project.env,
      cwd: project.root,
    });
    expect(result.code).toBe(0);
    const envelope = parseJson<Envelope<DoctorData>>(result.stdout);
    expect(envelope.data.healthy).toBe(true);
    expect(envelope.data.summary.fail).toBe(0);
    expect(envelope.data.checks.some((check) => check.id === 'database-integrity')).toBe(true);
  });

  it('shows and validates configuration', async () => {
    const showResult = await runCli(['config', 'show', '--root', project.root, '--json'], {
      env: project.env,
      cwd: project.root,
    });
    expect(showResult.code).toBe(0);
    const show = parseJson<Envelope<ConfigData>>(showResult.stdout);
    expect(show.data.config.name).toBe('fixture-app');
    expect(show.data.config.indexing.concurrency).toBe(8);
    expect(show.data.config.automation.mode).toBe('monitor');

    const validateResult = await runCli(['config', 'validate', '--root', project.root, '--json'], {
      env: project.env,
      cwd: project.root,
    });
    expect(validateResult.code).toBe(0);
    const validation = parseJson<Envelope<{ valid: boolean }>>(validateResult.stdout);
    expect(validation.data.valid).toBe(true);
  });

  it('refuses to initialize twice', async () => {
    const result = await runCli(['init', '--root', project.root, '--json'], {
      env: project.env,
      cwd: project.root,
    });
    expect(result.code).toBe(5);
    const envelope = parseJson<Envelope<never>>(result.stderr);
    expect(envelope.ok).toBe(false);
    expect(envelope.error?.code).toBe('ALREADY_INITIALIZED');
  });

  it('resets configuration with a backup', async () => {
    const result = await runCli(['config', 'reset', '--root', project.root, '--yes', '--json'], {
      env: project.env,
      cwd: project.root,
    });
    expect(result.code).toBe(0);
    const envelope = parseJson<Envelope<ResetData>>(result.stdout);
    expect(envelope.data.backupPath).toContain('config.json.backup-');
    const backup = await stat(envelope.data.backupPath);
    expect(backup.isFile()).toBe(true);
  });

  it('returns a structured error when the project is not initialized', async () => {
    const empty = await createTempDirectory('whaleum-empty-');
    try {
      const result = await runCli(['status', '--root', empty, '--json'], {
        env: project.env,
        cwd: empty,
      });
      expect(result.code).toBe(5);
      const envelope = parseJson<Envelope<never>>(result.stderr);
      expect(envelope.error?.code).toBe('PROJECT_NOT_INITIALIZED');
    } finally {
      await removeDirectory(empty);
    }
  });

  it('doctor reports a missing configuration as a failure', async () => {
    const empty = await createTempDirectory('whaleum-doctor-');
    try {
      const result = await runCli(['doctor', '--root', empty, '--json'], {
        env: project.env,
        cwd: empty,
      });
      expect(result.code).toBe(1);
      const envelope = parseJson<Envelope<DoctorData>>(result.stdout);
      expect(envelope.data.healthy).toBe(false);
      expect(envelope.data.checks.find((check) => check.id === 'project-config')?.status).toBe(
        'fail',
      );
    } finally {
      await removeDirectory(empty);
    }
  });
});

describe('Whaleum Git integration', () => {
  let project: SampleProject;

  beforeAll(async () => {
    project = await createSampleProject();
    await execFileAsync('git', ['-C', project.root, 'init', '-q']);
    await execFileAsync('git', ['-C', project.root, 'config', 'user.email', 'test@example.com']);
    await execFileAsync('git', ['-C', project.root, 'config', 'user.name', 'Whaleum Test']);
    await execFileAsync('git', ['-C', project.root, 'add', '.']);
    await execFileAsync('git', ['-C', project.root, 'commit', '-qm', 'initial commit']);
  });

  afterAll(async () => {
    await cleanupProject(project);
  });

  it('records the current Git state during init', async () => {
    const result = await runCli(['init', '--root', project.root, '--json'], {
      env: project.env,
      cwd: project.root,
    });
    expect(result.code).toBe(0);
    const envelope = parseJson<Envelope<InitData>>(result.stdout);
    expect(envelope.data.project.lastScanAt).not.toBeNull();

    const inspect = await runCli(['inspect', '--root', project.root, '--json'], {
      env: project.env,
      cwd: project.root,
    });
    const inspectEnvelope = parseJson<
      Envelope<{
        git: { info: { isRepository: boolean; commit: string | null; branch: string | null } };
      }>
    >(inspect.stdout);
    expect(inspectEnvelope.data.git.info.isRepository).toBe(true);
    expect(inspectEnvelope.data.git.info.commit).toHaveLength(40);
    expect(inspectEnvelope.data.git.info.branch).toBeTruthy();
  });
});
