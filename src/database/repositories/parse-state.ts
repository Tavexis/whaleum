import type { ParseStatus } from '../../shared/genome.js';
import type { WhaleumDatabase } from '../connection.js';

export interface ParseStateInput {
  path: string;
  contentHash: string;
  language: string;
  parser: string;
  parserVersion: string;
  status: ParseStatus;
  symbolsCount: number;
  dependenciesCount: number;
  syntaxErrors?: number;
  parsedAt: string;
  error?: string | null;
}

export interface ParseStateRecord extends ParseStateInput {
  projectId: string;
}

export interface ParseStateCounts {
  parsed: number;
  unsupported: number;
  failed: number;
  total: number;
}

interface ParseStateRow {
  project_id: string;
  path: string;
  content_hash: string;
  language: string;
  parser: string;
  parser_version: string;
  status: string;
  symbols_count: number;
  dependencies_count: number;
  syntax_errors: number;
  parsed_at: string;
  error: string | null;
}

function mapState(row: ParseStateRow): ParseStateRecord {
  return {
    projectId: row.project_id,
    path: row.path,
    contentHash: row.content_hash,
    language: row.language,
    parser: row.parser,
    parserVersion: row.parser_version,
    status: row.status as ParseStatus,
    symbolsCount: Number(row.symbols_count),
    dependenciesCount: Number(row.dependencies_count),
    syntaxErrors: Number(row.syntax_errors),
    parsedAt: row.parsed_at,
    error: row.error,
  };
}

const SELECT_COLUMNS = `project_id, path, content_hash, language, parser, parser_version, status,
  symbols_count, dependencies_count, syntax_errors, parsed_at, error`;

export class ParseStateRepository {
  constructor(private readonly database: WhaleumDatabase) {}

  get(projectId: string, path: string): ParseStateRecord | null {
    const row = this.database.queryOne<ParseStateRow>(
      `SELECT ${SELECT_COLUMNS}
       FROM file_parse_state WHERE project_id = ? AND path = ?;`,
      projectId,
      path,
    );
    return row ? mapState(row) : null;
  }

  list(projectId: string): ParseStateRecord[] {
    const rows = this.database.queryAll<ParseStateRow>(
      `SELECT ${SELECT_COLUMNS}
       FROM file_parse_state WHERE project_id = ? ORDER BY path ASC;`,
      projectId,
    );
    return rows.map(mapState);
  }

  upsert(projectId: string, state: ParseStateInput): void {
    this.database.run(
      `INSERT INTO file_parse_state
         (project_id, path, content_hash, language, parser, parser_version, status,
          symbols_count, dependencies_count, syntax_errors, parsed_at, error)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(project_id, path) DO UPDATE SET
         content_hash = excluded.content_hash,
         language = excluded.language,
         parser = excluded.parser,
         parser_version = excluded.parser_version,
         status = excluded.status,
         symbols_count = excluded.symbols_count,
         dependencies_count = excluded.dependencies_count,
         syntax_errors = excluded.syntax_errors,
         parsed_at = excluded.parsed_at,
         error = excluded.error;`,
      projectId,
      state.path,
      state.contentHash,
      state.language,
      state.parser,
      state.parserVersion,
      state.status,
      state.symbolsCount,
      state.dependenciesCount,
      state.syntaxErrors ?? 0,
      state.parsedAt,
      state.error ?? null,
    );
  }

  delete(projectId: string, path: string): void {
    this.database.run(
      'DELETE FROM file_parse_state WHERE project_id = ? AND path = ?;',
      projectId,
      path,
    );
  }

  deleteAll(projectId: string): void {
    this.database.run('DELETE FROM file_parse_state WHERE project_id = ?;', projectId);
  }

  counts(projectId: string): ParseStateCounts {
    const rows = this.database.queryAll<{ status: string; count: number }>(
      `SELECT status, COUNT(*) AS count FROM file_parse_state
       WHERE project_id = ? GROUP BY status;`,
      projectId,
    );
    const result: ParseStateCounts = { parsed: 0, unsupported: 0, failed: 0, total: 0 };
    for (const row of rows) {
      const count = Number(row.count);
      result.total += count;
      if (row.status === 'parsed') result.parsed = count;
      else if (row.status === 'unsupported') result.unsupported = count;
      else if (row.status === 'failed') result.failed = count;
    }
    return result;
  }
}
