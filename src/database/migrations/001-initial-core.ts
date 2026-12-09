import type { Migration } from '../migrator.js';

export const migration001InitialCore: Migration = {
  version: 1,
  name: 'initial-core',
  sql: `
CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  root_path TEXT NOT NULL UNIQUE,
  git_branch TEXT,
  git_commit TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_scan_at TEXT
);

CREATE TABLE project_configs (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (project_id, key)
);

CREATE TABLE files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  kind TEXT NOT NULL,
  language TEXT,
  size_bytes INTEGER NOT NULL CHECK (size_bytes >= 0),
  mtime_ms INTEGER NOT NULL,
  content_hash TEXT NOT NULL,
  is_binary INTEGER NOT NULL DEFAULT 0 CHECK (is_binary IN (0, 1)),
  indexed_at TEXT NOT NULL,
  UNIQUE (project_id, path)
);

CREATE INDEX idx_files_project_kind ON files(project_id, kind);
CREATE INDEX idx_files_project_language ON files(project_id, language);
CREATE INDEX idx_files_content_hash ON files(project_id, content_hash);

CREATE TABLE file_hashes (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (project_id, path, content_hash)
);

CREATE INDEX idx_file_hashes_hash ON file_hashes(project_id, content_hash);

CREATE TABLE commits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  hash TEXT NOT NULL,
  branch TEXT,
  author_name TEXT,
  author_email TEXT,
  committed_at TEXT,
  subject TEXT,
  is_current INTEGER NOT NULL DEFAULT 0 CHECK (is_current IN (0, 1)),
  recorded_at TEXT NOT NULL,
  UNIQUE (project_id, hash)
);

CREATE INDEX idx_commits_project_time ON commits(project_id, committed_at);

CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  timestamp TEXT NOT NULL,
  commit_hash TEXT,
  path TEXT,
  metadata_json TEXT,
  result TEXT,
  duration_ms INTEGER
);

CREATE INDEX idx_events_project_time ON events(project_id, timestamp);
CREATE INDEX idx_events_project_type ON events(project_id, type);

CREATE TABLE metric_definitions (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  unit TEXT NOT NULL,
  description TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('lower', 'higher', 'neutral')),
  created_at TEXT NOT NULL
);

CREATE TABLE measurements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  metric_key TEXT NOT NULL REFERENCES metric_definitions(key),
  value REAL NOT NULL,
  timestamp TEXT NOT NULL,
  commit_hash TEXT,
  context_json TEXT
);

CREATE INDEX idx_measurements_project_metric_time
  ON measurements(project_id, metric_key, timestamp);

CREATE TABLE indexing_jobs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  mode TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  files_seen INTEGER NOT NULL DEFAULT 0,
  files_indexed INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0,
  metadata_json TEXT
);

CREATE INDEX idx_indexing_jobs_project_time ON indexing_jobs(project_id, started_at);
`,
};
