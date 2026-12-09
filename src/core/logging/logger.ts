import pino, { type Logger } from 'pino';
import { dirname } from 'node:path';

import { VERSION } from '../../shared/version.js';
import { ensureDirectory } from '../../shared/utils/fs.js';

export type AppLogger = Logger;

export interface LoggerOptions {
  level?: string;
  filePath?: string;
  stderr?: boolean;
}

export async function createLogger(options: LoggerOptions = {}): Promise<AppLogger> {
  const level = (options.level ?? 'info') as pino.Level;
  const streams: pino.StreamEntry[] = [];

  if (options.filePath) {
    try {
      await ensureDirectory(dirname(options.filePath));
      streams.push({
        level,
        stream: pino.destination({ dest: options.filePath, sync: true, mkdir: true }),
      });
    } catch {
      // Logging must never prevent a command from running.
    }
  }
  if (options.stderr) {
    streams.push({ level, stream: pino.destination(2) });
  }

  if (streams.length === 0) {
    return pino({ level: 'silent' });
  }

  return pino(
    {
      level,
      base: { app: 'whaleum', version: VERSION },
      timestamp: pino.stdTimeFunctions.isoTime,
    },
    pino.multistream(streams),
  );
}

export function silentLogger(): AppLogger {
  return pino({ level: 'silent' });
}
