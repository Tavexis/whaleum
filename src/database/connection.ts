import type { DatabaseSync } from 'node:sqlite';
import type * as NodeSqlite from 'node:sqlite';
import { dirname } from 'node:path';

import { DatabaseError } from '../shared/errors.js';
import { ensureDirectory } from '../shared/utils/fs.js';

export type SqlValue = null | number | bigint | string | Uint8Array;

export interface RunResult {
  changes: number;
  lastInsertRowid: number;
}

export class WhaleumDatabase {
  readonly path: string;
  private readonly raw: DatabaseSync;
  private transactionDepth = 0;
  private closed = false;

  private constructor(path: string, raw: DatabaseSync) {
    this.path = path;
    this.raw = raw;
  }

  static async open(path: string): Promise<WhaleumDatabase> {
    if (path !== ':memory:') {
      await ensureDirectory(dirname(path));
    }
    let raw: DatabaseSync;
    try {
      const sqlite = process.getBuiltinModule('node:sqlite') as typeof NodeSqlite;
      raw = new sqlite.DatabaseSync(path);
    } catch (error) {
      throw new DatabaseError(`Could not open the Whaleum database at '${path}'.`, {
        cause: error,
        details: { path },
        hint: 'Check file permissions and available disk space.',
      });
    }
    try {
      raw.exec('PRAGMA foreign_keys = ON;');
      raw.exec('PRAGMA busy_timeout = 5000;');
      if (path !== ':memory:') {
        raw.exec('PRAGMA journal_mode = WAL;');
      }
      raw.exec('PRAGMA synchronous = NORMAL;');
    } catch (error) {
      raw.close();
      throw new DatabaseError(`Could not configure the Whaleum database at '${path}'.`, {
        cause: error,
        details: { path },
      });
    }
    return new WhaleumDatabase(path, raw);
  }

  exec(sql: string): void {
    try {
      this.raw.exec(sql);
    } catch (error) {
      throw new DatabaseError('Database statement failed.', { cause: error, details: { sql } });
    }
  }

  queryAll<T>(sql: string, ...parameters: SqlValue[]): T[] {
    try {
      return this.raw.prepare(sql).all(...parameters) as unknown as T[];
    } catch (error) {
      throw new DatabaseError('Database query failed.', { cause: error, details: { sql } });
    }
  }

  queryOne<T>(sql: string, ...parameters: SqlValue[]): T | undefined {
    try {
      return this.raw.prepare(sql).get(...parameters) as unknown as T | undefined;
    } catch (error) {
      throw new DatabaseError('Database query failed.', { cause: error, details: { sql } });
    }
  }

  run(sql: string, ...parameters: SqlValue[]): RunResult {
    try {
      const result = this.raw.prepare(sql).run(...parameters);
      return {
        changes: Number(result.changes),
        lastInsertRowid: Number(result.lastInsertRowid),
      };
    } catch (error) {
      throw new DatabaseError('Database write failed.', { cause: error, details: { sql } });
    }
  }

  transaction<T>(operation: () => T): T {
    if (this.transactionDepth > 0) {
      return operation();
    }
    this.transactionDepth += 1;
    try {
      this.raw.exec('BEGIN IMMEDIATE;');
      const result = operation();
      this.raw.exec('COMMIT;');
      return result;
    } catch (error) {
      try {
        this.raw.exec('ROLLBACK;');
      } catch {
        // Preserve the original failure.
      }
      throw error;
    } finally {
      this.transactionDepth -= 1;
    }
  }

  integrityCheck(): string[] {
    const rows = this.queryAll<{ integrity_check: string }>('PRAGMA integrity_check;');
    return rows.map((row) => row.integrity_check);
  }

  getSchemaVersion(): number {
    const row = this.queryOne<{ user_version: number }>('PRAGMA user_version;');
    return Number(row?.user_version ?? 0);
  }

  setSchemaVersion(version: number): void {
    this.exec(`PRAGMA user_version = ${Math.max(0, Math.trunc(version))};`);
  }

  close(): void {
    if (this.closed) {
      return;
    }
    if (this.transactionDepth > 0) {
      try {
        this.raw.exec('ROLLBACK;');
      } catch {
        // Ignore rollback failures while closing.
      }
      this.transactionDepth = 0;
    }
    this.raw.close();
    this.closed = true;
  }
}
