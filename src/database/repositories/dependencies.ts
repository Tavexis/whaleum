import type { DependencyKind, DependencyResolution } from '../../shared/genome.js';
import type { WhaleumDatabase } from '../connection.js';

export interface DependencyInput {
  fromPath: string;
  toPath: string | null;
  specifier: string;
  kind: DependencyKind;
  language: string;
  resolution: DependencyResolution;
  isExternal: boolean;
  evidence: string | null;
}

export interface DependencyRecord extends DependencyInput {
  id: number;
  projectId: string;
  indexedAt: string;
}

export interface DependencyFilter {
  fromPath?: string;
  fromPathPrefix?: string;
  toPath?: string;
  toPathPrefix?: string;
  resolution?: DependencyResolution;
  limit?: number;
  offset?: number;
}

export interface DependencyCounts {
  total: number;
  resolved: number;
  unresolved: number;
  external: number;
  builtin: number;
  unknown: number;
}

export interface ExternalDependencyCount {
  specifier: string;
  occurrences: number;
}

export interface DependencyCountByLanguage {
  language: string;
  dependencies: number;
}

export interface DependentCount {
  path: string;
  dependents: number;
}

export interface DependencyCountByPath {
  path: string;
  dependencies: number;
}

interface DependencyRow {
  id: number;
  project_id: string;
  from_path: string;
  to_path: string | null;
  specifier: string;
  kind: string;
  language: string;
  resolution: string;
  is_external: number;
  evidence: string | null;
  indexed_at: string;
}

function mapDependency(row: DependencyRow): DependencyRecord {
  return {
    id: Number(row.id),
    projectId: row.project_id,
    fromPath: row.from_path,
    toPath: row.to_path,
    specifier: row.specifier,
    kind: row.kind as DependencyKind,
    language: row.language,
    resolution: row.resolution as DependencyResolution,
    isExternal: Number(row.is_external) === 1,
    evidence: row.evidence,
    indexedAt: row.indexed_at,
  };
}

const SELECT_COLUMNS = `id, project_id, from_path, to_path, specifier, kind, language,
  resolution, is_external, evidence, indexed_at`;

export class DependencyRepository {
  constructor(private readonly database: WhaleumDatabase) {}

  replaceForPath(
    projectId: string,
    fromPath: string,
    dependencies: readonly DependencyInput[],
    timestamp: string,
  ): void {
    this.database.transaction(() => {
      this.database.run(
        'DELETE FROM dependencies WHERE project_id = ? AND from_path = ?;',
        projectId,
        fromPath,
      );
      for (const dependency of dependencies) {
        this.database.run(
          `INSERT INTO dependencies
             (project_id, from_path, to_path, specifier, kind, language, resolution,
              is_external, evidence, indexed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          projectId,
          dependency.fromPath,
          dependency.toPath,
          dependency.specifier,
          dependency.kind,
          dependency.language,
          dependency.resolution,
          dependency.isExternal ? 1 : 0,
          dependency.evidence,
          timestamp,
        );
      }
    });
  }

  deleteForPath(projectId: string, fromPath: string): void {
    this.database.run(
      'DELETE FROM dependencies WHERE project_id = ? AND from_path = ?;',
      projectId,
      fromPath,
    );
  }

  deleteAll(projectId: string): void {
    this.database.run('DELETE FROM dependencies WHERE project_id = ?;', projectId);
  }

  list(projectId: string, filter: DependencyFilter = {}): DependencyRecord[] {
    const { clauses, parameters } = buildFilter(projectId, filter);
    const limit = clampLimit(filter.limit, 200, 5_000);
    const offset = Math.max(0, Math.trunc(filter.offset ?? 0));
    const rows = this.database.queryAll<DependencyRow>(
      `SELECT ${SELECT_COLUMNS} FROM dependencies
       WHERE ${clauses.join(' AND ')}
       ORDER BY from_path ASC, specifier ASC
       LIMIT ? OFFSET ?;`,
      ...parameters,
      limit,
      offset,
    );
    return rows.map(mapDependency);
  }

  count(projectId: string, filter: DependencyFilter = {}): number {
    const { clauses, parameters } = buildFilter(projectId, filter);
    const row = this.database.queryOne<{ count: number }>(
      `SELECT COUNT(*) AS count FROM dependencies WHERE ${clauses.join(' AND ')};`,
      ...parameters,
    );
    return Number(row?.count ?? 0);
  }

  listFrom(projectId: string, fromPath: string, limit = 500): DependencyRecord[] {
    return this.list(projectId, { fromPath, limit });
  }

  listTo(projectId: string, toPath: string, limit = 500): DependencyRecord[] {
    return this.list(projectId, { toPath, limit });
  }

  counts(projectId: string): DependencyCounts {
    const rows = this.database.queryAll<{ resolution: string; count: number }>(
      `SELECT resolution, COUNT(*) AS count FROM dependencies
       WHERE project_id = ? GROUP BY resolution;`,
      projectId,
    );
    const result: DependencyCounts = {
      total: 0,
      resolved: 0,
      unresolved: 0,
      external: 0,
      builtin: 0,
      unknown: 0,
    };
    for (const row of rows) {
      const count = Number(row.count);
      result.total += count;
      if (row.resolution === 'resolved') result.resolved = count;
      else if (row.resolution === 'unresolved') result.unresolved = count;
      else if (row.resolution === 'external') result.external = count;
      else if (row.resolution === 'builtin') result.builtin = count;
      else result.unknown += count;
    }
    return result;
  }

  externalCounts(projectId: string, limit = 20): ExternalDependencyCount[] {
    return this.database
      .queryAll<{ specifier: string; occurrences: number }>(
        `SELECT specifier, COUNT(*) AS occurrences FROM dependencies
         WHERE project_id = ? AND is_external = 1
         GROUP BY specifier ORDER BY occurrences DESC, specifier ASC LIMIT ?;`,
        projectId,
        clampLimit(limit, 20, 200),
      )
      .map((row) => ({ specifier: row.specifier, occurrences: Number(row.occurrences) }));
  }

  topDependents(projectId: string, limit = 20): DependentCount[] {
    return this.database
      .queryAll<{ path: string; dependents: number }>(
        `SELECT to_path AS path, COUNT(DISTINCT from_path) AS dependents
         FROM dependencies
         WHERE project_id = ? AND to_path IS NOT NULL AND resolution = 'resolved'
         GROUP BY to_path ORDER BY dependents DESC, path ASC LIMIT ?;`,
        projectId,
        clampLimit(limit, 20, 200),
      )
      .map((row) => ({ path: row.path, dependents: Number(row.dependents) }));
  }

  countsByFromPath(projectId: string): DependencyCountByPath[] {
    return this.database
      .queryAll<{ path: string; dependencies: number }>(
        `SELECT from_path AS path, COUNT(*) AS dependencies FROM dependencies
         WHERE project_id = ? GROUP BY from_path ORDER BY path ASC;`,
        projectId,
      )
      .map((row) => ({ path: row.path, dependencies: Number(row.dependencies) }));
  }

  countsByLanguage(projectId: string): DependencyCountByLanguage[] {
    return this.database
      .queryAll<{ language: string; dependencies: number }>(
        `SELECT language, COUNT(*) AS dependencies FROM dependencies
         WHERE project_id = ? GROUP BY language ORDER BY dependencies DESC, language ASC;`,
        projectId,
      )
      .map((row) => ({ language: row.language, dependencies: Number(row.dependencies) }));
  }

  countsByToPath(projectId: string): DependencyCountByPath[] {
    return this.database
      .queryAll<{ path: string; dependencies: number }>(
        `SELECT to_path AS path, COUNT(*) AS dependencies FROM dependencies
         WHERE project_id = ? AND to_path IS NOT NULL GROUP BY to_path ORDER BY path ASC;`,
        projectId,
      )
      .map((row) => ({ path: row.path, dependencies: Number(row.dependencies) }));
  }
}

function escapeLike(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

function buildFilter(
  projectId: string,
  filter: DependencyFilter,
): { clauses: string[]; parameters: Array<string | number> } {
  const clauses = ['project_id = ?'];
  const parameters: Array<string | number> = [projectId];
  if (filter.fromPath !== undefined) {
    clauses.push('from_path = ?');
    parameters.push(filter.fromPath);
  }
  if (filter.fromPathPrefix !== undefined && filter.fromPathPrefix.length > 0) {
    clauses.push("from_path LIKE ? ESCAPE '\\'");
    parameters.push(`${escapeLike(filter.fromPathPrefix)}/%`);
  }
  if (filter.toPath !== undefined) {
    clauses.push('to_path = ?');
    parameters.push(filter.toPath);
  }
  if (filter.toPathPrefix !== undefined && filter.toPathPrefix.length > 0) {
    clauses.push("to_path LIKE ? ESCAPE '\\'");
    parameters.push(`${escapeLike(filter.toPathPrefix)}/%`);
  }
  if (filter.resolution !== undefined) {
    clauses.push('resolution = ?');
    parameters.push(filter.resolution);
  }
  return { clauses, parameters };
}

function clampLimit(value: number | undefined, fallback: number, maximum: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(1, Math.min(maximum, Math.trunc(value)));
}
