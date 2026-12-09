import type { WhaleumDatabase } from '../connection.js';

export type FileKind = 'source' | 'test' | 'config' | 'manifest' | 'docs' | 'binary' | 'other';

export interface InventoryFile {
  path: string;
  kind: FileKind;
  language: string | null;
  sizeBytes: number;
  mtimeMs: number;
  contentHash: string;
  isBinary: boolean;
}

export interface FileRecord extends InventoryFile {
  id: number;
  projectId: string;
  indexedAt: string;
}

export interface ReplaceInventoryResult {
  added: number;
  changed: number;
  unchanged: number;
  removed: number;
}

export interface CountByKind {
  kind: FileKind;
  files: number;
  bytes: number;
}

export interface CountByLanguage {
  language: string;
  files: number;
  bytes: number;
}

export interface InventoryTotals {
  files: number;
  bytes: number;
}

interface FileRow {
  id: number;
  project_id: string;
  path: string;
  kind: string;
  language: string | null;
  size_bytes: number;
  mtime_ms: number;
  content_hash: string;
  is_binary: number;
  indexed_at: string;
}

function mapFile(row: FileRow): FileRecord {
  return {
    id: Number(row.id),
    projectId: row.project_id,
    path: row.path,
    kind: row.kind as FileKind,
    language: row.language,
    sizeBytes: Number(row.size_bytes),
    mtimeMs: Number(row.mtime_ms),
    contentHash: row.content_hash,
    isBinary: Number(row.is_binary) === 1,
    indexedAt: row.indexed_at,
  };
}

export class FileRepository {
  constructor(private readonly database: WhaleumDatabase) {}

  list(projectId: string): FileRecord[] {
    const rows = this.database.queryAll<FileRow>(
      `SELECT id, project_id, path, kind, language, size_bytes, mtime_ms, content_hash, is_binary, indexed_at
       FROM files WHERE project_id = ? ORDER BY path ASC;`,
      projectId,
    );
    return rows.map(mapFile);
  }

  getByPath(projectId: string, path: string): FileRecord | null {
    const row = this.database.queryOne<FileRow>(
      `SELECT id, project_id, path, kind, language, size_bytes, mtime_ms, content_hash, is_binary, indexed_at
       FROM files WHERE project_id = ? AND path = ?;`,
      projectId,
      path,
    );
    return row ? mapFile(row) : null;
  }

  replaceInventory(projectId: string, files: readonly InventoryFile[]): ReplaceInventoryResult {
    const existing = this.list(projectId);
    const existingByPath = new Map(existing.map((file) => [file.path, file]));
    const incomingPaths = new Set(files.map((file) => file.path));
    const removedPaths = existing
      .filter((file) => !incomingPaths.has(file.path))
      .map((file) => file.path);

    let added = 0;
    let changed = 0;
    let unchanged = 0;
    const timestamp = new Date().toISOString();

    this.database.transaction(() => {
      for (const file of files) {
        const previous = existingByPath.get(file.path);
        if (previous === undefined) {
          added += 1;
        } else if (this.isChanged(previous, file)) {
          changed += 1;
        } else {
          unchanged += 1;
          continue;
        }

        this.database.run(
          `INSERT INTO files
             (project_id, path, kind, language, size_bytes, mtime_ms, content_hash, is_binary, indexed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(project_id, path) DO UPDATE SET
             kind = excluded.kind,
             language = excluded.language,
             size_bytes = excluded.size_bytes,
             mtime_ms = excluded.mtime_ms,
             content_hash = excluded.content_hash,
             is_binary = excluded.is_binary,
             indexed_at = excluded.indexed_at;`,
          projectId,
          file.path,
          file.kind,
          file.language,
          file.sizeBytes,
          file.mtimeMs,
          file.contentHash,
          file.isBinary ? 1 : 0,
          timestamp,
        );

        this.database.run(
          `INSERT INTO file_hashes (project_id, path, content_hash, first_seen_at, last_seen_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(project_id, path, content_hash) DO UPDATE SET
             last_seen_at = excluded.last_seen_at;`,
          projectId,
          file.path,
          file.contentHash,
          timestamp,
          timestamp,
        );
      }

      for (const path of removedPaths) {
        this.database.run('DELETE FROM files WHERE project_id = ? AND path = ?;', projectId, path);
      }
    });

    return { added, changed, unchanged, removed: removedPaths.length };
  }

  countByKind(projectId: string): CountByKind[] {
    return this.database
      .queryAll<{ kind: string; files: number; bytes: number }>(
        `SELECT kind, COUNT(*) AS files, COALESCE(SUM(size_bytes), 0) AS bytes
         FROM files WHERE project_id = ?
         GROUP BY kind ORDER BY kind ASC;`,
        projectId,
      )
      .map((row) => ({
        kind: row.kind as FileKind,
        files: Number(row.files),
        bytes: Number(row.bytes),
      }));
  }

  countByLanguage(projectId: string): CountByLanguage[] {
    return this.database
      .queryAll<{ language: string; files: number; bytes: number }>(
        `SELECT COALESCE(language, 'Unknown') AS language,
                COUNT(*) AS files,
                COALESCE(SUM(size_bytes), 0) AS bytes
         FROM files WHERE project_id = ?
         GROUP BY COALESCE(language, 'Unknown')
         ORDER BY files DESC, language ASC;`,
        projectId,
      )
      .map((row) => ({
        language: row.language,
        files: Number(row.files),
        bytes: Number(row.bytes),
      }));
  }

  totals(projectId: string): InventoryTotals {
    const row = this.database.queryOne<{ files: number; bytes: number }>(
      `SELECT COUNT(*) AS files, COALESCE(SUM(size_bytes), 0) AS bytes
       FROM files WHERE project_id = ?;`,
      projectId,
    );
    return { files: Number(row?.files ?? 0), bytes: Number(row?.bytes ?? 0) };
  }

  private isChanged(previous: FileRecord, next: InventoryFile): boolean {
    return (
      previous.contentHash !== next.contentHash ||
      previous.kind !== next.kind ||
      previous.language !== next.language ||
      previous.sizeBytes !== next.sizeBytes ||
      previous.mtimeMs !== next.mtimeMs ||
      previous.isBinary !== next.isBinary
    );
  }
}
