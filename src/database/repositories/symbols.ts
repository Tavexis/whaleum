import type { SymbolKind } from '../../shared/genome.js';
import type { WhaleumDatabase } from '../connection.js';

export interface SymbolInput {
  path: string;
  language: string;
  kind: SymbolKind;
  name: string;
  qualifiedName: string;
  signature: string | null;
  startLine: number;
  startColumn: number;
  endLine: number;
  endColumn: number;
  isExported: boolean | null;
  exportEvidence: string | null;
  metadata?: unknown;
}

export interface SymbolRecord extends SymbolInput {
  id: number;
  projectId: string;
  indexedAt: string;
}

export interface SymbolFilter {
  pathPrefix?: string;
  kind?: SymbolKind;
  exported?: boolean;
  name?: string;
  nameContains?: string;
  limit?: number;
  offset?: number;
}

export interface SymbolCountByKind {
  kind: string;
  symbols: number;
}

export interface SymbolCountByLanguage {
  language: string;
  symbols: number;
}

export interface SymbolCountByPath {
  path: string;
  symbols: number;
}

interface SymbolRow {
  id: number;
  project_id: string;
  path: string;
  language: string;
  kind: string;
  name: string;
  qualified_name: string;
  signature: string | null;
  start_line: number;
  start_column: number;
  end_line: number;
  end_column: number;
  is_exported: number | null;
  export_evidence: string | null;
  metadata_json: string | null;
  indexed_at: string;
}

function mapSymbol(row: SymbolRow): SymbolRecord {
  let metadata: unknown = null;
  if (row.metadata_json !== null) {
    try {
      metadata = JSON.parse(row.metadata_json) as unknown;
    } catch {
      metadata = row.metadata_json;
    }
  }
  return {
    id: Number(row.id),
    projectId: row.project_id,
    path: row.path,
    language: row.language,
    kind: row.kind as SymbolKind,
    name: row.name,
    qualifiedName: row.qualified_name,
    signature: row.signature,
    startLine: Number(row.start_line),
    startColumn: Number(row.start_column),
    endLine: Number(row.end_line),
    endColumn: Number(row.end_column),
    isExported: row.is_exported === null ? null : Number(row.is_exported) === 1,
    exportEvidence: row.export_evidence,
    metadata,
    indexedAt: row.indexed_at,
  };
}

const SELECT_COLUMNS = `id, project_id, path, language, kind, name, qualified_name, signature,
  start_line, start_column, end_line, end_column, is_exported, export_evidence, metadata_json, indexed_at`;

export class SymbolRepository {
  constructor(private readonly database: WhaleumDatabase) {}

  replaceForPath(
    projectId: string,
    path: string,
    symbols: readonly SymbolInput[],
    timestamp: string,
  ): void {
    this.database.transaction(() => {
      this.database.run('DELETE FROM symbols WHERE project_id = ? AND path = ?;', projectId, path);
      for (const symbol of symbols) {
        this.database.run(
          `INSERT INTO symbols
             (project_id, path, language, kind, name, qualified_name, signature,
              start_line, start_column, end_line, end_column, is_exported, export_evidence,
              metadata_json, indexed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          projectId,
          symbol.path,
          symbol.language,
          symbol.kind,
          symbol.name,
          symbol.qualifiedName,
          symbol.signature,
          symbol.startLine,
          symbol.startColumn,
          symbol.endLine,
          symbol.endColumn,
          symbol.isExported === null ? null : symbol.isExported ? 1 : 0,
          symbol.exportEvidence,
          symbol.metadata === undefined ? null : JSON.stringify(symbol.metadata),
          timestamp,
        );
      }
    });
  }

  deleteForPath(projectId: string, path: string): void {
    this.database.run('DELETE FROM symbols WHERE project_id = ? AND path = ?;', projectId, path);
  }

  deleteAll(projectId: string): void {
    this.database.run('DELETE FROM symbols WHERE project_id = ?;', projectId);
  }

  list(projectId: string, filter: SymbolFilter = {}): SymbolRecord[] {
    const { clauses, parameters } = buildFilter(projectId, filter);
    const limit = clampLimit(filter.limit, 100, 1_000);
    const offset = Math.max(0, Math.trunc(filter.offset ?? 0));
    const rows = this.database.queryAll<SymbolRow>(
      `SELECT ${SELECT_COLUMNS} FROM symbols
       WHERE ${clauses.join(' AND ')}
       ORDER BY path ASC, start_line ASC, start_column ASC
       LIMIT ? OFFSET ?;`,
      ...parameters,
      limit,
      offset,
    );
    return rows.map(mapSymbol);
  }

  count(projectId: string, filter: SymbolFilter = {}): number {
    const { clauses, parameters } = buildFilter(projectId, filter);
    const row = this.database.queryOne<{ count: number }>(
      `SELECT COUNT(*) AS count FROM symbols WHERE ${clauses.join(' AND ')};`,
      ...parameters,
    );
    return Number(row?.count ?? 0);
  }

  listForPath(projectId: string, path: string): SymbolRecord[] {
    const rows = this.database.queryAll<SymbolRow>(
      `SELECT ${SELECT_COLUMNS} FROM symbols
       WHERE project_id = ? AND path = ?
       ORDER BY start_line ASC, start_column ASC;`,
      projectId,
      path,
    );
    return rows.map(mapSymbol);
  }

  total(projectId: string): number {
    const row = this.database.queryOne<{ count: number }>(
      'SELECT COUNT(*) AS count FROM symbols WHERE project_id = ?;',
      projectId,
    );
    return Number(row?.count ?? 0);
  }

  countsByKind(projectId: string): SymbolCountByKind[] {
    return this.database
      .queryAll<{ kind: string; symbols: number }>(
        `SELECT kind, COUNT(*) AS symbols FROM symbols
         WHERE project_id = ? GROUP BY kind ORDER BY symbols DESC, kind ASC;`,
        projectId,
      )
      .map((row) => ({ kind: row.kind, symbols: Number(row.symbols) }));
  }

  countsByLanguage(projectId: string): SymbolCountByLanguage[] {
    return this.database
      .queryAll<{ language: string; symbols: number }>(
        `SELECT language, COUNT(*) AS symbols FROM symbols
         WHERE project_id = ? GROUP BY language ORDER BY symbols DESC, language ASC;`,
        projectId,
      )
      .map((row) => ({ language: row.language, symbols: Number(row.symbols) }));
  }

  countsByPath(projectId: string): SymbolCountByPath[] {
    return this.database
      .queryAll<{ path: string; symbols: number }>(
        `SELECT path, COUNT(*) AS symbols FROM symbols
         WHERE project_id = ? GROUP BY path ORDER BY path ASC;`,
        projectId,
      )
      .map((row) => ({ path: row.path, symbols: Number(row.symbols) }));
  }

  exportedCount(projectId: string): number {
    const row = this.database.queryOne<{ count: number }>(
      'SELECT COUNT(*) AS count FROM symbols WHERE project_id = ? AND is_exported = 1;',
      projectId,
    );
    return Number(row?.count ?? 0);
  }
}

function escapeLike(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

function buildFilter(
  projectId: string,
  filter: SymbolFilter,
): { clauses: string[]; parameters: Array<string | number> } {
  const clauses = ['project_id = ?'];
  const parameters: Array<string | number> = [projectId];
  if (filter.pathPrefix !== undefined && filter.pathPrefix.length > 0) {
    clauses.push("(path = ? OR path LIKE ? ESCAPE '\\')");
    parameters.push(filter.pathPrefix, `${escapeLike(filter.pathPrefix)}/%`);
  }
  if (filter.kind !== undefined) {
    clauses.push('kind = ?');
    parameters.push(filter.kind);
  }
  if (filter.exported !== undefined) {
    clauses.push('is_exported = ?');
    parameters.push(filter.exported ? 1 : 0);
  }
  if (filter.name !== undefined && filter.name.length > 0) {
    clauses.push('name = ?');
    parameters.push(filter.name);
  }
  if (filter.nameContains !== undefined && filter.nameContains.length > 0) {
    clauses.push("name LIKE ? ESCAPE '\\'");
    parameters.push(`%${escapeLike(filter.nameContains)}%`);
  }
  return { clauses, parameters };
}

function clampLimit(value: number | undefined, fallback: number, maximum: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(1, Math.min(maximum, Math.trunc(value)));
}
