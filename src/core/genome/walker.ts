import { readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { opendir } from 'node:fs/promises';

import ignore from 'ignore';

import { DEFAULT_IGNORE_FILENAMES } from '../../shared/constants.js';
import { ConfigError, IoError } from '../../shared/errors.js';
import { readTextFile, toPosixPath } from '../../shared/utils/fs.js';

export type SkipReason =
  | 'ignored'
  | 'symlink'
  | 'symlink-outside-root'
  | 'too-large'
  | 'unreadable'
  | 'special-file'
  | 'depth-limit'
  | 'cycle';

export interface SkippedEntry {
  path: string;
  reason: SkipReason;
  detail?: string;
}

export interface WalkedFile {
  absolutePath: string;
  relativePath: string;
  sizeBytes: number;
  mtimeMs: number;
  isSymlink: boolean;
}

export interface WalkOptions {
  root: string;
  excludes: readonly string[];
  maxFileSizeBytes: number;
  followSymlinks: boolean;
  additionalIgnoreFiles?: readonly string[];
  additionalExcludes?: readonly string[];
}

export interface WalkResult {
  files: WalkedFile[];
  skipped: SkippedEntry[];
  directoriesScanned: number;
  includeRules: string[];
}

const FORCED_EXCLUDES = ['.git/', '.whaleum/'];
const MAXIMUM_DEPTH = 100;
const MAXIMUM_SKIPPED_ENTRIES = 2_000;

function isInside(root: string, target: string): boolean {
  const relativePath = relative(root, target);
  return relativePath === '' || (!relativePath.startsWith(`..${sep}`) && relativePath !== '..');
}

function isIgnored(matcher: ignore.Ignore, path: string, directory: boolean): boolean {
  if (path.length === 0) {
    return false;
  }
  return matcher.ignores(directory ? `${path}/` : path);
}

async function loadIgnorePatterns(root: string, options: WalkOptions): Promise<string[]> {
  const patterns: string[] = [
    ...FORCED_EXCLUDES,
    ...options.excludes,
    ...(options.additionalExcludes ?? []),
  ];
  const filenames = [...DEFAULT_IGNORE_FILENAMES, ...(options.additionalIgnoreFiles ?? [])];
  for (const filename of filenames) {
    const path = resolve(root, filename);
    let text: string;
    try {
      text = await readFile(path, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        continue;
      }
      throw new IoError(`Could not read ignore rules from '${path}'.`, {
        cause: error,
        details: { path },
      });
    }
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed.length === 0 || trimmed.startsWith('#')) {
        continue;
      }
      patterns.push(trimmed);
    }
  }
  return patterns;
}

export async function walkProject(options: WalkOptions): Promise<WalkResult> {
  const root = resolve(options.root);
  let rootReal: string;
  try {
    rootReal = await realpath(root);
  } catch (error) {
    throw new IoError(`Project root '${root}' is not accessible.`, {
      cause: error,
      details: { root },
    });
  }

  const patterns = await loadIgnorePatterns(root, options);
  const matcher = ignore();
  try {
    matcher.add(patterns);
  } catch (error) {
    throw new ConfigError('The project ignore rules are invalid.', {
      cause: error,
      details: { patterns },
    });
  }

  const files: WalkedFile[] = [];
  const skipped: SkippedEntry[] = [];
  const visitedDirectories = new Set<string>([rootReal]);
  let directoriesScanned = 0;

  const skip = (path: string, reason: SkipReason, detail?: string): void => {
    if (skipped.length < MAXIMUM_SKIPPED_ENTRIES) {
      skipped.push(detail === undefined ? { path, reason } : { path, reason, detail });
    }
  };

  const visit = async (
    absoluteDirectory: string,
    relativeDirectory: string,
    depth: number,
  ): Promise<void> => {
    if (depth > MAXIMUM_DEPTH) {
      skip(relativeDirectory, 'depth-limit');
      return;
    }
    directoriesScanned += 1;
    let directory;
    try {
      directory = await opendir(absoluteDirectory);
    } catch (error) {
      skip(relativeDirectory, 'unreadable', (error as Error).message);
      return;
    }

    try {
      for await (const entry of directory) {
        const relativePath = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
        const absolutePath = resolve(absoluteDirectory, entry.name);
        const posixRelativePath = toPosixPath(relativePath);

        if (entry.isSymbolicLink()) {
          if (!options.followSymlinks) {
            skip(posixRelativePath, 'symlink');
            continue;
          }
          let target: string;
          try {
            target = await realpath(absolutePath);
          } catch (error) {
            skip(posixRelativePath, 'unreadable', (error as Error).message);
            continue;
          }
          if (!isInside(rootReal, target)) {
            skip(posixRelativePath, 'symlink-outside-root');
            continue;
          }
          let targetInfo;
          try {
            targetInfo = await stat(target);
          } catch (error) {
            skip(posixRelativePath, 'unreadable', (error as Error).message);
            continue;
          }
          if (targetInfo.isDirectory()) {
            if (visitedDirectories.has(target)) {
              skip(posixRelativePath, 'cycle');
              continue;
            }
            if (isIgnored(matcher, posixRelativePath, true)) {
              continue;
            }
            visitedDirectories.add(target);
            await visit(target, relativePath, depth + 1);
          } else if (targetInfo.isFile()) {
            if (isIgnored(matcher, posixRelativePath, false)) {
              continue;
            }
            if (targetInfo.size > options.maxFileSizeBytes) {
              skip(posixRelativePath, 'too-large', `${targetInfo.size} bytes`);
              continue;
            }
            files.push({
              absolutePath,
              relativePath: posixRelativePath,
              sizeBytes: targetInfo.size,
              mtimeMs: targetInfo.mtimeMs,
              isSymlink: true,
            });
          } else {
            skip(posixRelativePath, 'special-file');
          }
          continue;
        }

        if (entry.isDirectory()) {
          if (isIgnored(matcher, posixRelativePath, true)) {
            continue;
          }
          await visit(absolutePath, relativePath, depth + 1);
          continue;
        }

        if (!entry.isFile()) {
          skip(posixRelativePath, 'special-file');
          continue;
        }

        if (isIgnored(matcher, posixRelativePath, false)) {
          continue;
        }

        let info;
        try {
          info = await stat(absolutePath);
        } catch (error) {
          skip(posixRelativePath, 'unreadable', (error as Error).message);
          continue;
        }
        if (info.size > options.maxFileSizeBytes) {
          skip(posixRelativePath, 'too-large', `${info.size} bytes`);
          continue;
        }
        files.push({
          absolutePath,
          relativePath: posixRelativePath,
          sizeBytes: info.size,
          mtimeMs: info.mtimeMs,
          isSymlink: false,
        });
      }
    } catch (error) {
      skip(relativeDirectory, 'unreadable', (error as Error).message);
    }
  };

  await visit(root, '', 0);
  files.sort((left, right) => left.relativePath.localeCompare(right.relativePath));

  return {
    files,
    skipped,
    directoriesScanned,
    includeRules: patterns,
  };
}

export async function readSmallTextFile(
  path: string,
  maximumBytes = 2_000_000,
): Promise<string | null> {
  const info = await stat(path).catch(() => null);
  if (info === null || !info.isFile() || info.size > maximumBytes) {
    return null;
  }
  return readTextFile(path);
}

export function isAbsolutePath(path: string): boolean {
  return isAbsolute(path);
}
