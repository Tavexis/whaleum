import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface GitInfo {
  isRepository: boolean;
  repositoryRoot: string | null;
  branch: string | null;
  commit: string | null;
  dirtyFiles: number | null;
  remoteUrl: string | null;
  lastCommitAt: string | null;
  lastCommitSubject: string | null;
}

export interface GitProbe {
  available: boolean;
  version: string | null;
  info: GitInfo | null;
  error: string | null;
}

const EMPTY_GIT_INFO: GitInfo = {
  isRepository: false,
  repositoryRoot: null,
  branch: null,
  commit: null,
  dirtyFiles: null,
  remoteUrl: null,
  lastCommitAt: null,
  lastCommitSubject: null,
};

let gitVersionPromise: Promise<string | null> | null = null;

async function gitVersion(): Promise<string | null> {
  if (gitVersionPromise === null) {
    gitVersionPromise = execFileAsync('git', ['--version'], {
      timeout: 5_000,
      maxBuffer: 1024 * 1024,
      encoding: 'utf8',
    })
      .then(({ stdout }) => String(stdout).trim() || null)
      .catch(() => null);
  }
  return gitVersionPromise;
}

async function runGit(root: string, args: readonly string[]): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('git', ['-C', root, ...args], {
      timeout: 10_000,
      maxBuffer: 4 * 1024 * 1024,
      encoding: 'utf8',
    });
    return String(stdout).trim();
  } catch {
    return null;
  }
}

export async function probeGit(root: string): Promise<GitProbe> {
  const version = await gitVersion();
  if (version === null) {
    return {
      available: false,
      version: null,
      info: null,
      error: 'Git is not installed or is not available on PATH.',
    };
  }

  const insideWorkTree = await runGit(root, ['rev-parse', '--is-inside-work-tree']);
  if (insideWorkTree !== 'true') {
    return {
      available: true,
      version,
      info: { ...EMPTY_GIT_INFO },
      error: null,
    };
  }

  const repositoryRoot = await runGit(root, ['rev-parse', '--show-toplevel']);
  const commit = await runGit(root, ['rev-parse', '--verify', 'HEAD']);
  const symbolicBranch = await runGit(root, ['symbolic-ref', '--quiet', '--short', 'HEAD']);
  const branch = symbolicBranch ?? (commit ? 'detached HEAD' : null);
  const status = await runGit(root, ['status', '--porcelain=v1', '-z']);
  const dirtyFiles =
    status === null ? null : status.split('\0').filter((entry) => entry.length > 0).length;
  const remoteUrl = await runGit(root, ['config', '--get', 'remote.origin.url']);
  const lastCommit = await runGit(root, ['log', '-1', '--format=%cI%n%s']);
  const [lastCommitAt, ...subjectParts] = lastCommit?.split('\n') ?? [];

  return {
    available: true,
    version,
    error: null,
    info: {
      isRepository: true,
      repositoryRoot,
      branch,
      commit: commit && commit.length > 0 ? commit : null,
      dirtyFiles,
      remoteUrl: remoteUrl && remoteUrl.length > 0 ? remoteUrl : null,
      lastCommitAt: lastCommitAt && lastCommitAt.length > 0 ? lastCommitAt : null,
      lastCommitSubject: subjectParts.length > 0 ? subjectParts.join('\n') : null,
    },
  };
}
