import type { WhaleumDatabase } from '../connection.js';

export type IndexingJobStatus = 'running' | 'completed' | 'failed';

export interface StartIndexingJobInput {
  id: string;
  projectId: string;
  mode: string;
  startedAt: string;
  metadata?: unknown;
}

export interface FinishIndexingJobInput {
  id: string;
  status: Exclude<IndexingJobStatus, 'running'>;
  finishedAt: string;
  filesSeen: number;
  filesIndexed: number;
  errors: number;
  metadata?: unknown;
}

export interface IndexingJobRecord {
  id: string;
  projectId: string;
  mode: string;
  status: IndexingJobStatus;
  startedAt: string;
  finishedAt: string | null;
  filesSeen: number;
  filesIndexed: number;
  errors: number;
  metadata: unknown;
}

interface IndexingJobRow {
  id: string;
  project_id: string;
  mode: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  files_seen: number;
  files_indexed: number;
  errors: number;
  metadata_json: string | null;
}

function mapJob(row: IndexingJobRow): IndexingJobRecord {
  let metadata: unknown = null;
  if (row.metadata_json !== null) {
    try {
      metadata = JSON.parse(row.metadata_json) as unknown;
    } catch {
      metadata = row.metadata_json;
    }
  }
  return {
    id: row.id,
    projectId: row.project_id,
    mode: row.mode,
    status: row.status as IndexingJobStatus,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    filesSeen: Number(row.files_seen),
    filesIndexed: Number(row.files_indexed),
    errors: Number(row.errors),
    metadata,
  };
}

export class IndexingJobRepository {
  constructor(private readonly database: WhaleumDatabase) {}

  start(input: StartIndexingJobInput): void {
    this.database.run(
      `INSERT INTO indexing_jobs
         (id, project_id, mode, status, started_at, finished_at, files_seen, files_indexed, errors, metadata_json)
       VALUES (?, ?, ?, 'running', ?, NULL, 0, 0, 0, ?);`,
      input.id,
      input.projectId,
      input.mode,
      input.startedAt,
      input.metadata === undefined ? null : JSON.stringify(input.metadata),
    );
  }

  finish(input: FinishIndexingJobInput): void {
    this.database.run(
      `UPDATE indexing_jobs
       SET status = ?, finished_at = ?, files_seen = ?, files_indexed = ?, errors = ?, metadata_json = ?
       WHERE id = ?;`,
      input.status,
      input.finishedAt,
      input.filesSeen,
      input.filesIndexed,
      input.errors,
      input.metadata === undefined ? null : JSON.stringify(input.metadata),
      input.id,
    );
  }

  latest(projectId: string): IndexingJobRecord | null {
    const row = this.database.queryOne<IndexingJobRow>(
      `SELECT id, project_id, mode, status, started_at, finished_at, files_seen, files_indexed, errors, metadata_json
       FROM indexing_jobs WHERE project_id = ? ORDER BY started_at DESC, rowid DESC LIMIT 1;`,
      projectId,
    );
    return row ? mapJob(row) : null;
  }

  list(projectId: string, limit = 20): IndexingJobRecord[] {
    const safeLimit = Math.max(1, Math.min(200, Math.trunc(limit)));
    const rows = this.database.queryAll<IndexingJobRow>(
      `SELECT id, project_id, mode, status, started_at, finished_at, files_seen, files_indexed, errors, metadata_json
       FROM indexing_jobs WHERE project_id = ? ORDER BY started_at DESC, rowid DESC LIMIT ?;`,
      projectId,
      safeLimit,
    );
    return rows.map(mapJob);
  }
}
