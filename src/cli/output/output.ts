import { Chalk } from 'chalk';

import type { JsonFailure, JsonSuccess } from '../../shared/result.js';
import { VERSION } from '../../shared/version.js';

export interface OutputOptions {
  json: boolean;
  color: boolean;
  verbose: boolean;
}

export interface TableColumn {
  header: string;
  key: string;
  align?: 'left' | 'right';
}

const ANSI_PATTERN = /\u001B\[[0-9;]*m/g; // eslint-disable-line no-control-regex

function visibleLength(value: string): number {
  return value.replace(ANSI_PATTERN, '').length;
}

function pad(value: string, width: number, align: 'left' | 'right'): string {
  const length = visibleLength(value);
  if (length >= width) {
    return value;
  }
  const padding = ' '.repeat(width - length);
  return align === 'right' ? `${padding}${value}` : `${value}${padding}`;
}

function truncateVisible(value: string, width: number): string {
  if (visibleLength(value) <= width) {
    return value;
  }
  if (width <= 1) {
    return '…';
  }
  return `${value.slice(0, width - 1)}…`;
}

export class Output {
  readonly json: boolean;
  readonly verbose: boolean;
  private readonly color: boolean;
  private readonly chalk: InstanceType<typeof Chalk>;

  constructor(options: OutputOptions) {
    this.json = options.json;
    this.verbose = options.verbose;
    this.color = options.color;
    this.chalk = new Chalk({ level: options.color ? 1 : 0 });
  }

  write(text = ''): void {
    process.stdout.write(`${text}\n`);
  }

  errorWrite(text = ''): void {
    process.stderr.write(`${text}\n`);
  }

  heading(title: string, subtitle?: string): void {
    this.write();
    this.write(this.chalk.bold.blueBright(title));
    if (subtitle) {
      this.write(this.chalk.gray(subtitle));
    }
  }

  section(title: string): void {
    this.write();
    this.write(this.chalk.bold.cyan(title));
  }

  keyValue(rows: ReadonlyArray<readonly [string, string | null | undefined]>): void {
    const width = Math.max(0, ...rows.map(([key]) => key.length));
    for (const [key, value] of rows) {
      const displayValue =
        value === null || value === undefined ? this.chalk.gray('unknown') : value;
      this.write(`  ${this.chalk.gray(pad(key, width, 'left'))}  ${displayValue}`);
    }
  }

  table(headers: readonly string[], rows: ReadonlyArray<ReadonlyArray<string | number>>): void {
    if (rows.length === 0) {
      this.write(this.chalk.gray('  (no rows)'));
      return;
    }
    const stringRows = rows.map((row) => row.map((cell) => String(cell)));
    const widths = headers.map((header, index) =>
      Math.max(header.length, ...stringRows.map((row) => (row[index] ?? '').length)),
    );
    const terminalWidth = process.stdout.columns ?? 100;
    const maximumWidth = Math.max(40, terminalWidth - 2);
    const separators = (headers.length - 1) * 2;
    let totalWidth = widths.reduce((sum, width) => sum + width, 0) + separators;
    while (totalWidth > maximumWidth) {
      let widestIndex = 0;
      for (let index = 1; index < widths.length; index += 1) {
        if ((widths[index] ?? 0) > (widths[widestIndex] ?? 0)) {
          widestIndex = index;
        }
      }
      if ((widths[widestIndex] ?? 0) <= 4) {
        break;
      }
      widths[widestIndex] = (widths[widestIndex] ?? 0) - 1;
      totalWidth -= 1;
    }

    this.write(
      `  ${headers.map((header, index) => pad(header, widths[index] ?? header.length, 'left')).join('  ')}`,
    );
    this.write(`  ${widths.map((width) => '-'.repeat(width)).join('  ')}`);
    for (const row of stringRows) {
      const cells = row.map((cell, index) =>
        pad(
          truncateVisible(cell, widths[index] ?? cell.length),
          widths[index] ?? cell.length,
          'left',
        ),
      );
      this.write(`  ${cells.join('  ')}`);
    }
  }

  bullets(items: readonly string[]): void {
    for (const item of items) {
      this.write(`  - ${item}`);
    }
  }

  success(message: string): void {
    this.write(`${this.chalk.green('OK')} ${message}`);
  }

  warning(message: string): void {
    this.write(`${this.chalk.yellow('WARN')} ${message}`);
  }

  error(message: string): void {
    this.errorWrite(`${this.chalk.red('ERROR')} ${message}`);
  }

  info(message: string): void {
    this.write(`${this.chalk.blueBright('INFO')} ${message}`);
  }

  check(status: 'pass' | 'warn' | 'fail' | 'info', label: string, message: string): void {
    if (status === 'pass') {
      this.write(`  ${this.chalk.green('PASS')} ${label}: ${message}`);
    } else if (status === 'warn') {
      this.write(`  ${this.chalk.yellow('WARN')} ${label}: ${message}`);
    } else if (status === 'fail') {
      this.write(`  ${this.chalk.red('FAIL')} ${label}: ${message}`);
    } else {
      this.write(`  ${this.chalk.blueBright('INFO')} ${label}: ${message}`);
    }
  }

  muted(message: string): void {
    this.write(this.chalk.gray(message));
  }

  debug(message: string, details?: unknown): void {
    if (!this.verbose) {
      return;
    }
    const suffix = details === undefined ? '' : ` ${JSON.stringify(details)}`;
    this.errorWrite(this.chalk.gray(`DEBUG ${message}${suffix}`));
  }

  jsonSuccess<T>(command: string, data: T, durationMs: number): void {
    const envelope: JsonSuccess<T> = {
      ok: true,
      command,
      version: VERSION,
      timestamp: new Date().toISOString(),
      durationMs,
      data,
    };
    process.stdout.write(`${JSON.stringify(envelope, null, 2)}\n`);
  }

  jsonFailure(
    command: string,
    error: { code: string; message: string; details?: unknown; hint?: string },
    durationMs: number,
  ): void {
    const envelope: JsonFailure = {
      ok: false,
      command,
      version: VERSION,
      timestamp: new Date().toISOString(),
      durationMs,
      error,
    };
    process.stderr.write(`${JSON.stringify(envelope, null, 2)}\n`);
  }

  get colorEnabled(): boolean {
    return this.color;
  }
}
