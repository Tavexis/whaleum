import { createHash, randomUUID } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';

import { DatabaseError, IoError } from '../errors.js';

export async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

export async function ensureDirectory(path: string): Promise<void> {
  try {
    await mkdir(path, { recursive: true });
  } catch (error) {
    throw new IoError(`Could not create directory '${path}': ${errorText(error)}`, {
      cause: error,
      details: { path },
    });
  }
}

export async function readTextFile(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (isNodeError(error) && error.code === 'ENOENT') {
      return null;
    }
    throw new IoError(`Could not read '${path}': ${errorText(error)}`, {
      cause: error,
      details: { path },
    });
  }
}

export async function readJsonFile(path: string): Promise<unknown> {
  const text = await readTextFile(path);
  if (text === null) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new IoError(`Invalid JSON in '${path}': ${errorText(error)}`, {
      cause: error,
      details: { path },
    });
  }
}

export async function writeJsonAtomic(path: string, value: unknown, mode = 0o600): Promise<void> {
  await ensureDirectory(dirname(path));
  const tempPath = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, {
      encoding: 'utf8',
      mode,
    });
    await rename(tempPath, path);
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => undefined);
    throw new IoError(`Could not write '${path}': ${errorText(error)}`, {
      cause: error,
      details: { path },
    });
  }
}

export async function realpathOrResolve(path: string): Promise<string> {
  const absolute = resolve(path);
  try {
    return await realpath(absolute);
  } catch {
    return absolute;
  }
}

export async function fileSize(path: string): Promise<number | null> {
  try {
    const info = await stat(path);
    return info.isFile() ? info.size : null;
  } catch {
    return null;
  }
}

export function projectIdForRoot(root: string): string {
  return createHash('sha256').update(root).digest('hex').slice(0, 16);
}

export function toPosixPath(path: string): string {
  return path.split('\\').join('/');
}

export function resolveFrom(base: string, path: string): string {
  return isAbsolute(path) ? path : resolve(base, path);
}

export function joinIfRelative(base: string, path: string): string {
  return isAbsolute(path) ? path : join(base, path);
}

export function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error;
}

export function errorText(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

export async function assertDirectoryWritable(path: string): Promise<void> {
  try {
    await access(path, fsConstants.W_OK);
  } catch (error) {
    throw new IoError(`Directory '${path}' is not writable.`, {
      cause: error,
      details: { path },
    });
  }
}

export function databaseError(message: string, error: unknown, details?: unknown): DatabaseError {
  return new DatabaseError(`${message}: ${errorText(error)}`, {
    cause: error,
    details,
  });
}
