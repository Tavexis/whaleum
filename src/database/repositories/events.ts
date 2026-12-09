import type { WhaleumDatabase } from '../connection.js';

export interface EventInput {
  projectId: string;
  type: string;
  timestamp?: string;
  commitHash?: string | null;
  path?: string | null;
  metadata?: unknown;
  result?: string | null;
  durationMs?: number | null;
}

export interface EventRecord {
  id: number;
  projectId: string;
  type: string;
  timestamp: string;
  commitHash: string | null;
  path: string | null;
  metadata: unknown;
  result: string | null;
  durationMs: number | null;
}

interface EventRow {
  id: number;
  project_id: string;
  type: string;
  timestamp: string;
  commit_hash: string | null;
  path: string | null;
  metadata_json: string | null;
  result: string | null;
  duration_ms: number | null;
}

function safeParseJson(value: string | null): unknown {
  if (value === null) {
    return null;
  }
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

function mapEvent(row: EventRow): EventRecord {
  return {
    id: Number(row.id),
    projectId: row.project_id,
    type: row.type,
    timestamp: row.timestamp,
    commitHash: row.commit_hash,
    path: row.path,
    metadata: safeParseJson(row.metadata_json),
    result: row.result,
    durationMs: row.duration_ms === null ? null : Number(row.duration_ms),
  };
}

export class EventRepository {
  constructor(private readonly database: WhaleumDatabase) {}

  record(input: EventInput): number {
    const result = this.database.run(
      `INSERT INTO events
         (project_id, type, timestamp, commit_hash, path, metadata_json, result, duration_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
      input.projectId,
      input.type,
      input.timestamp ?? new Date().toISOString(),
      input.commitHash ?? null,
      input.path ?? null,
      input.metadata === undefined ? null : JSON.stringify(input.metadata),
      input.result ?? null,
      input.durationMs ?? null,
    );
    return result.lastInsertRowid;
  }

  recent(projectId: string, limit = 10): EventRecord[] {
    const safeLimit = Math.max(1, Math.min(500, Math.trunc(limit)));
    const rows = this.database.queryAll<EventRow>(
      `SELECT id, project_id, type, timestamp, commit_hash, path, metadata_json, result, duration_ms
       FROM events WHERE project_id = ? ORDER BY timestamp DESC, id DESC LIMIT ?;`,
      projectId,
      safeLimit,
    );
    return rows.map(mapEvent);
  }
}
