import { createHash } from 'node:crypto';

import { DatabaseError } from '../shared/errors.js';
import type { WhaleumDatabase } from './connection.js';

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export interface MigrationResult {
  applied: number[];
  currentVersion: number;
}

interface AppliedMigrationRow {
  version: number;
  name: string;
  checksum: string;
  applied_at: string;
}

function checksum(sql: string): string {
  return createHash('sha256').update(sql).digest('hex');
}

function ensureMigrationTable(database: WhaleumDatabase): void {
  database.exec(`
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  checksum TEXT NOT NULL,
  applied_at TEXT NOT NULL
);
`);
}

export function migrate(
  database: WhaleumDatabase,
  migrations: readonly Migration[],
): MigrationResult {
  ensureMigrationTable(database);
  const ordered = [...migrations].sort((left, right) => left.version - right.version);
  const appliedRows = database.queryAll<AppliedMigrationRow>(
    'SELECT version, name, checksum, applied_at FROM schema_migrations ORDER BY version;',
  );

  const byVersion = new Map(ordered.map((migration) => [migration.version, migration]));
  for (const row of appliedRows) {
    const migration = byVersion.get(Number(row.version));
    if (migration === undefined) {
      throw new DatabaseError(
        `Database schema version ${row.version} is newer than this Whaleum build supports.`,
        {
          details: { databaseVersion: row.version, supportedVersion: ordered.at(-1)?.version ?? 0 },
        },
      );
    }
    if (checksum(migration.sql) !== row.checksum) {
      throw new DatabaseError(
        `Migration ${migration.version} (${migration.name}) has changed since it was applied.`,
        { details: { version: migration.version, name: migration.name } },
      );
    }
  }

  const appliedVersions = new Set(appliedRows.map((row) => Number(row.version)));
  const newlyApplied: number[] = [];

  for (const migration of ordered) {
    if (appliedVersions.has(migration.version)) {
      continue;
    }
    database.transaction(() => {
      database.exec(migration.sql);
      database.run(
        'INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, ?);',
        migration.version,
        migration.name,
        checksum(migration.sql),
        new Date().toISOString(),
      );
    });
    newlyApplied.push(migration.version);
  }

  const latestVersion = ordered.at(-1)?.version ?? 0;
  database.setSchemaVersion(latestVersion);
  return { applied: newlyApplied, currentVersion: latestVersion };
}
