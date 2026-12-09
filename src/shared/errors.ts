export const ExitCode = {
  Success: 0,
  General: 1,
  Usage: 2,
  Configuration: 3,
  Database: 4,
  NotInitialized: 5,
  Git: 6,
  Io: 7,
  Validation: 8,
  Internal: 9,
} as const;

export type ExitCode = (typeof ExitCode)[keyof typeof ExitCode];

export type ErrorCode =
  | 'USAGE_ERROR'
  | 'CONFIG_INVALID'
  | 'CONFIG_NOT_FOUND'
  | 'ALREADY_INITIALIZED'
  | 'PROJECT_NOT_INITIALIZED'
  | 'DATABASE_ERROR'
  | 'MIGRATION_ERROR'
  | 'GIT_ERROR'
  | 'IO_ERROR'
  | 'VALIDATION_ERROR'
  | 'PERMISSION_ERROR'
  | 'UNSUPPORTED'
  | 'INTERNAL_ERROR';

export interface WhaleumErrorOptions {
  code?: ErrorCode;
  exitCode?: ExitCode;
  details?: unknown;
  hint?: string;
  cause?: unknown;
}

export class WhaleumError extends Error {
  readonly code: ErrorCode;
  readonly exitCode: ExitCode;
  readonly details?: unknown;
  readonly hint?: string;

  constructor(message: string, options: WhaleumErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'WhaleumError';
    this.code = options.code ?? 'INTERNAL_ERROR';
    this.exitCode = options.exitCode ?? ExitCode.General;
    this.details = options.details;
    this.hint = options.hint;
  }
}

export class UsageError extends WhaleumError {
  constructor(message: string, options: Omit<WhaleumErrorOptions, 'code' | 'exitCode'> = {}) {
    super(message, { ...options, code: 'USAGE_ERROR', exitCode: ExitCode.Usage });
    this.name = 'UsageError';
  }
}

export class ConfigError extends WhaleumError {
  constructor(message: string, options: Omit<WhaleumErrorOptions, 'code' | 'exitCode'> = {}) {
    super(message, { ...options, code: 'CONFIG_INVALID', exitCode: ExitCode.Configuration });
    this.name = 'ConfigError';
  }
}

export class NotInitializedError extends WhaleumError {
  constructor(message: string, options: Omit<WhaleumErrorOptions, 'code' | 'exitCode'> = {}) {
    super(message, {
      ...options,
      code: 'PROJECT_NOT_INITIALIZED',
      exitCode: ExitCode.NotInitialized,
      hint: options.hint ?? `Run 'whaleum init' in the project root first.`,
    });
    this.name = 'NotInitializedError';
  }
}

export class DatabaseError extends WhaleumError {
  constructor(message: string, options: Omit<WhaleumErrorOptions, 'code' | 'exitCode'> = {}) {
    super(message, { ...options, code: 'DATABASE_ERROR', exitCode: ExitCode.Database });
    this.name = 'DatabaseError';
  }
}

export class IoError extends WhaleumError {
  constructor(message: string, options: Omit<WhaleumErrorOptions, 'code' | 'exitCode'> = {}) {
    super(message, { ...options, code: 'IO_ERROR', exitCode: ExitCode.Io });
    this.name = 'IoError';
  }
}

export class GitError extends WhaleumError {
  constructor(message: string, options: Omit<WhaleumErrorOptions, 'code' | 'exitCode'> = {}) {
    super(message, { ...options, code: 'GIT_ERROR', exitCode: ExitCode.Git });
    this.name = 'GitError';
  }
}

export class AlreadyInitializedError extends WhaleumError {
  constructor(message: string, options: Omit<WhaleumErrorOptions, 'code' | 'exitCode'> = {}) {
    super(message, {
      ...options,
      code: 'ALREADY_INITIALIZED',
      exitCode: ExitCode.NotInitialized,
    });
    this.name = 'AlreadyInitializedError';
  }
}

export class UnsupportedError extends WhaleumError {
  constructor(message: string, options: Omit<WhaleumErrorOptions, 'code' | 'exitCode'> = {}) {
    super(message, { ...options, code: 'UNSUPPORTED', exitCode: ExitCode.Validation });
    this.name = 'UnsupportedError';
  }
}

export class ValidationError extends WhaleumError {
  constructor(message: string, options: Omit<WhaleumErrorOptions, 'code' | 'exitCode'> = {}) {
    super(message, { ...options, code: 'VALIDATION_ERROR', exitCode: ExitCode.Validation });
    this.name = 'ValidationError';
  }
}

export function isWhaleumError(error: unknown): error is WhaleumError {
  return error instanceof WhaleumError;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

export function errorStack(error: unknown): string | undefined {
  if (error instanceof Error) {
    return error.stack;
  }
  return undefined;
}
