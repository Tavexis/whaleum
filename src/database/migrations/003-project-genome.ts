import type { Migration } from '../migrator.js';

export const migration003ProjectGenome: Migration = {
  version: 3,
  name: 'project-genome-symbols-dependencies',
  sql: `
CREATE TABLE symbols (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  language TEXT NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  qualified_name TEXT NOT NULL,
  signature TEXT,
  start_line INTEGER NOT NULL CHECK (start_line >= 1),
  start_column INTEGER NOT NULL CHECK (start_column >= 1),
  end_line INTEGER NOT NULL CHECK (end_line >= 1),
  end_column INTEGER NOT NULL CHECK (end_column >= 1),
  is_exported INTEGER CHECK (is_exported IN (0, 1) OR is_exported IS NULL),
  export_evidence TEXT,
  metadata_json TEXT,
  indexed_at TEXT NOT NULL
);

CREATE INDEX idx_symbols_project_path ON symbols(project_id, path);
CREATE INDEX idx_symbols_project_name ON symbols(project_id, name);
CREATE INDEX idx_symbols_project_kind ON symbols(project_id, kind);
CREATE INDEX idx_symbols_project_qualified ON symbols(project_id, qualified_name);

CREATE TABLE dependencies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  from_path TEXT NOT NULL,
  to_path TEXT,
  specifier TEXT NOT NULL,
  kind TEXT NOT NULL,
  language TEXT NOT NULL,
  resolution TEXT NOT NULL,
  is_external INTEGER NOT NULL DEFAULT 0 CHECK (is_external IN (0, 1)),
  evidence TEXT,
  indexed_at TEXT NOT NULL
);

CREATE INDEX idx_dependencies_project_from ON dependencies(project_id, from_path);
CREATE INDEX idx_dependencies_project_to ON dependencies(project_id, to_path);
CREATE INDEX idx_dependencies_project_specifier ON dependencies(project_id, specifier);
CREATE INDEX idx_dependencies_project_resolution ON dependencies(project_id, resolution);

CREATE TABLE file_parse_state (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  language TEXT NOT NULL,
  parser TEXT NOT NULL,
  parser_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('parsed', 'unsupported', 'failed')),
  symbols_count INTEGER NOT NULL DEFAULT 0 CHECK (symbols_count >= 0),
  dependencies_count INTEGER NOT NULL DEFAULT 0 CHECK (dependencies_count >= 0),
  syntax_errors INTEGER NOT NULL DEFAULT 0 CHECK (syntax_errors >= 0),
  parsed_at TEXT NOT NULL,
  error TEXT,
  PRIMARY KEY (project_id, path)
);

CREATE INDEX idx_file_parse_state_project_status ON file_parse_state(project_id, status);
`,
};
