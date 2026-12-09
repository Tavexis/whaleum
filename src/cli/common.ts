import type { Command } from 'commander';

import { Output } from './output/output.js';
import { isWhaleumError, errorMessage, errorStack } from '../shared/errors.js';

export interface CommonOptions {
  json?: boolean;
  color?: boolean;
  verbose?: boolean;
  root?: string;
}

export interface CommandResultMeta {
  exitCode?: number;
}

export function addCommonOptions(command: Command): Command {
  return command
    .option('--json', 'emit a machine-readable JSON envelope')
    .option('--no-color', 'disable ANSI colors')
    .option('--verbose', 'write diagnostic logs to stderr')
    .option('--root <path>', 'project directory or a directory inside the project');
}

export function createOutput(options: CommonOptions): Output {
  const color =
    options.color === false
      ? false
      : Boolean(process.stdout.isTTY) &&
        process.env.NO_COLOR === undefined &&
        process.env.TERM !== 'dumb';
  return new Output({
    json: options.json === true,
    color,
    verbose: options.verbose === true,
  });
}

export async function runCommand<T>(
  commandName: string,
  options: CommonOptions,
  execute: () => Promise<T>,
  render: (result: T, output: Output) => void,
): Promise<void> {
  const output = createOutput(options);
  const started = performance.now();
  try {
    const result = await execute();
    const durationMs = Math.max(0, performance.now() - started);
    if (output.json) {
      output.jsonSuccess(commandName, result, durationMs);
    } else {
      render(result, output);
    }
  } catch (error) {
    const durationMs = Math.max(0, performance.now() - started);
    if (isWhaleumError(error)) {
      if (output.json) {
        output.jsonFailure(
          commandName,
          {
            code: error.code,
            message: error.message,
            ...(error.details === undefined ? {} : { details: error.details }),
            ...(error.hint === undefined ? {} : { hint: error.hint }),
          },
          durationMs,
        );
      } else {
        output.error(error.message);
        if (error.hint) {
          output.errorWrite(`Hint: ${error.hint}`);
        }
        if (error.details !== undefined) {
          output.errorWrite(`Details: ${JSON.stringify(error.details)}`);
        }
        if (output.verbose && error.stack) {
          output.errorWrite(error.stack);
        }
      }
      process.exitCode = error.exitCode;
      return;
    }

    const message = errorMessage(error);
    if (output.json) {
      output.jsonFailure(
        commandName,
        {
          code: 'INTERNAL_ERROR',
          message,
          ...(output.verbose && errorStack(error) ? { details: { stack: errorStack(error) } } : {}),
        },
        durationMs,
      );
    } else {
      output.error(`Unexpected failure: ${message}`);
      if (output.verbose && errorStack(error)) {
        output.errorWrite(errorStack(error) ?? '');
      }
    }
    process.exitCode = 9;
  }
}
