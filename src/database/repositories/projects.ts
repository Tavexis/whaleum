import { DatabaseError } from '../../shared/errors.js';
import type { WhaleumDatabase } from '../connection.js';

export interface ProjectRecord {
  id: string;
  name: string;
  rootPath: string;
  gitBranch: string | null;
  gitCommit: string | null;
  createdAt: string;
  updatedAt: string;
  lastScanAt: string | null;
}

export interface UpsertProjectInput {
  id: string;
  name: string;
  rootPath: string;
  gitBranch?: string | null;
  gitCommit?: string | null;
  timestamp: string;
}

interface ProjectRow {
  id: string;
  name: string;
  root_path: string;
  git_branch: string | null;
  git_commit: string | null;
  created_at: string;
  updated_at: string;
  last_scan_at: string | null;
}

function mapProject(row: ProjectRow): ProjectRecord {
  return {
    id: row.id,
    name: row.name,
    rootPath: row.root_path,
    gitBranch: row.git_branch,
    gitCommit: row.git_commit,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastScanAt: row.last_scan_at,
  };
}

export class ProjectRepository {
  constructor(private readonly database: WhaleumDatabase) {}

  upsert(input: UpsertProjectInput): ProjectRecord {
    try {
      this.database.run(
        `INSERT INTO projects
           (id, name, root_path, git_branch, git_commit, created_at, updated_at, last_scan_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           root_path = excluded.root_path,
           git_branch = excluded.git_branch,
           git_commit = excluded.git_commit,
           updated_at = excluded.updated_at;`,
        input.id,
        input.name,
        input.rootPath,
        input.gitBranch ?? null,
        input.gitCommit ?? null,
        input.timestamp,
        input.timestamp,
      );
    } catch (error) {
      if (error instanceof DatabaseError) {
        throw new DatabaseError('Could not register the project in the Whaleum database.', {
          cause: error,
          details: { projectId: input.id, rootPath: input.rootPath },
          hint: 'The project root may already be registered under a different id. Inspect the metadata directory.',
        });
      }
      throw error;
    }
    const project = this.getById(input.id);
    if (project === null) {
      throw new DatabaseError('Project registration did not persist.', {
        details: { projectId: input.id },
      });
    }
    return project;
  }

  getById(id: string): ProjectRecord | null {
    const row = this.database.queryOne<ProjectRow>(
      `SELECT id, name, root_path, git_branch, git_commit, created_at, updated_at, last_scan_at
       FROM projects WHERE id = ?;`,
      id,
    );
    return row ? mapProject(row) : null;
  }

  findByRoot(rootPath: string): ProjectRecord | null {
    const row = this.database.queryOne<ProjectRow>(
      `SELECT id, name, root_path, git_branch, git_commit, created_at, updated_at, last_scan_at
       FROM projects WHERE root_path = ?;`,
      rootPath,
    );
    return row ? mapProject(row) : null;
  }

  updateAfterScan(
    id: string,
    input: { lastScanAt: string; gitBranch: string | null; gitCommit: string | null },
  ): void {
    this.database.run(
      `UPDATE projects
       SET last_scan_at = ?, git_branch = ?, git_commit = ?, updated_at = ?
       WHERE id = ?;`,
      input.lastScanAt,
      input.gitBranch,
      input.gitCommit,
      input.lastScanAt,
      id,
    );
  }

  count(): number {
    const row = this.database.queryOne<{ count: number }>(
      'SELECT COUNT(*) AS count FROM projects;',
    );
    return Number(row?.count ?? 0);
  }
}
