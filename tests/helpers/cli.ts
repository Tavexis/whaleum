import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const CLI_PATH = fileURLToPath(new URL('../../dist/cli.js', import.meta.url));
const TEST_ROOT = '/tmp/opencode';

export interface CliResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface CliOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  timeout?: number;
}

export async function runCli(
  args: readonly string[],
  options: CliOptions = {},
): Promise<CliResult> {
  const env = { ...process.env, NO_COLOR: '1', ...options.env };
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [CLI_PATH, ...args], {
      cwd: options.cwd ?? process.cwd(),
      env,
      timeout: options.timeout ?? 60_000,
      maxBuffer: 20 * 1024 * 1024,
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const failure = error as {
      code?: number | string;
      stdout?: string;
      stderr?: string;
    };
    return {
      code: typeof failure.code === 'number' ? failure.code : 1,
      stdout: failure.stdout ?? '',
      stderr: failure.stderr ?? '',
    };
  }
}

export function parseJson<T = unknown>(text: string): T {
  return JSON.parse(text) as T;
}

export async function createTempDirectory(prefix = 'whaleum-test-'): Promise<string> {
  await mkdir(TEST_ROOT, { recursive: true });
  return mkdtemp(join(TEST_ROOT, prefix));
}

export async function writeFixture(
  root: string,
  files: Readonly<Record<string, string | Uint8Array>>,
): Promise<void> {
  for (const [relativePath, content] of Object.entries(files)) {
    const absolutePath = join(root, relativePath);
    await mkdir(dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, content);
  }
}

export async function removeDirectory(path: string): Promise<void> {
  await rm(path, { recursive: true, force: true });
}

export interface SampleProject {
  root: string;
  dataDir: string;
  homeDir: string;
  env: NodeJS.ProcessEnv;
}

export async function createSampleProject(): Promise<SampleProject> {
  const root = await createTempDirectory('whaleum-sample-');
  const dataDir = await createTempDirectory('whaleum-data-');
  const homeDir = await createTempDirectory('whaleum-home-');
  await writeFixture(root, {
    'package.json': JSON.stringify(
      {
        name: 'fixture-app',
        private: true,
        packageManager: 'pnpm@12.0.0',
        scripts: {
          build: 'tsc',
          test: 'vitest run',
        },
        dependencies: {
          react: '^19.0.0',
        },
        devDependencies: {
          typescript: '^6.0.0',
          vitest: '^5.0.0',
        },
      },
      null,
      2,
    ),
    'src/math.ts': 'export function add(a: number, b: number): number { return a + b; }\n',
    'src/auth.ts':
      "import { add } from './math.js';\n\nexport function authenticateUser(name: string): string {\n  return `user:${add(1, 1)}:${name}`;\n}\n",
    'tests/auth.test.ts':
      "import { expect, it } from 'vitest';\nimport { authenticateUser } from '../src/auth.js';\n\nit('works', () => { expect(authenticateUser('a')).toContain('a'); });\n",
    'docs/architecture.md': '# Architecture\n',
    'README.md': '# Fixture App\n',
    '.gitignore': 'node_modules/\ndist/\n',
    'node_modules/ignored.js': 'module.exports = 1;\n',
    '.github/workflows/ci.yml': 'name: CI\non: [push]\n',
  });
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: homeDir,
    XDG_CONFIG_HOME: join(homeDir, '.config'),
    XDG_DATA_HOME: join(homeDir, '.local', 'share'),
    WHALEUM_DATA_DIR: dataDir,
    NO_COLOR: '1',
  };
  return { root, dataDir, homeDir, env };
}

export async function cleanupProject(project: SampleProject): Promise<void> {
  await removeDirectory(project.root);
  await removeDirectory(project.dataDir);
  await removeDirectory(project.homeDir);
}
