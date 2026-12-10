import { afterEach, describe, expect, it } from 'vitest';

import { WhaleumDatabase } from '../../../src/database/connection.js';
import { MIGRATIONS } from '../../../src/database/migrations/index.js';
import { migrate } from '../../../src/database/migrator.js';
import { DatabaseError } from '../../../src/shared/errors.js';

let database: WhaleumDatabase | null = null;

afterEach(() => {
  database?.close();
  database = null;
});

describe('database migrations', () => {
  it('applies migrations once and creates the core schema', async () => {
    database = await WhaleumDatabase.open(':memory:');
    const first = migrate(database, MIGRATIONS);
    expect(first.applied).toEqual([1, 2, 3]);
    expect(first.currentVersion).toBe(3);
    expect(database.getSchemaVersion()).toBe(3);

    const tables = database.queryAll<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name;",
    );
    const names = tables.map((table) => table.name);
    expect(names).toContain('projects');
    expect(names).toContain('files');
    expect(names).toContain('events');
    expect(names).toContain('measurements');
    expect(names).toContain('schema_migrations');
    expect(names).toContain('symbols');
    expect(names).toContain('dependencies');
    expect(names).toContain('file_parse_state');

    const second = migrate(database, MIGRATIONS);
    expect(second.applied).toEqual([]);
    expect(second.currentVersion).toBe(3);

    const metrics = database.queryOne<{ count: number }>(
      'SELECT COUNT(*) AS count FROM metric_definitions;',
    );
    expect(Number(metrics?.count)).toBeGreaterThan(0);
  });

  it('enforces foreign keys and cascades project deletion', async () => {
    database = await WhaleumDatabase.open(':memory:');
    migrate(database, MIGRATIONS);
    const timestamp = new Date().toISOString();
    database.run(
      'INSERT INTO projects (id, name, root_path, created_at, updated_at) VALUES (?, ?, ?, ?, ?);',
      'p1',
      'project',
      '/tmp/project',
      timestamp,
      timestamp,
    );
    database.run(
      `INSERT INTO files
        (project_id, path, kind, language, size_bytes, mtime_ms, content_hash, is_binary, indexed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      'p1',
      'src/a.ts',
      'source',
      'typescript',
      10,
      1000,
      'hash',
      0,
      timestamp,
    );
    expect(
      Number(database.queryOne<{ count: number }>('SELECT COUNT(*) AS count FROM files;')?.count),
    ).toBe(1);

    database.run('DELETE FROM projects WHERE id = ?;', 'p1');
    expect(
      Number(database.queryOne<{ count: number }>('SELECT COUNT(*) AS count FROM files;')?.count),
    ).toBe(0);
  });

  it('detects a changed migration checksum', async () => {
    database = await WhaleumDatabase.open(':memory:');
    migrate(database, MIGRATIONS);
    const tampered = MIGRATIONS.map((migration) =>
      migration.version === 1 ? { ...migration, sql: `${migration.sql}\n-- changed` } : migration,
    );
    expect(() => migrate(database as WhaleumDatabase, tampered)).toThrow(DatabaseError);
  });

  it('rejects a database schema newer than the application', async () => {
    database = await WhaleumDatabase.open(':memory:');
    migrate(database, MIGRATIONS);
    database.run(
      "INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (99, 'future', 'x', ?);",
      new Date().toISOString(),
    );
    expect(() => migrate(database as WhaleumDatabase, MIGRATIONS)).toThrow(DatabaseError);
  });
});
