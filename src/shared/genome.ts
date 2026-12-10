/**
 * Shared Project Genome domain vocabulary.
 *
 * These types are intentionally independent of SQLite and Tree-sitter so that the
 * database layer, parsing layer and services agree on the same deterministic vocabulary.
 */

export const SYMBOL_KINDS = [
  'function',
  'method',
  'class',
  'interface',
  'struct',
  'union',
  'enum',
  'type',
  'trait',
  'impl',
  'module',
  'namespace',
  'variable',
] as const;

export type SymbolKind = (typeof SYMBOL_KINDS)[number];

export const DEPENDENCY_KINDS = ['import', 'export', 'include', 'use', 'require'] as const;

export type DependencyKind = (typeof DEPENDENCY_KINDS)[number];

export const DEPENDENCY_RESOLUTIONS = [
  'resolved',
  'unresolved',
  'external',
  'builtin',
  'unknown',
] as const;

export type DependencyResolution = (typeof DEPENDENCY_RESOLUTIONS)[number];

export const PARSE_STATUSES = ['parsed', 'unsupported', 'failed'] as const;

export type ParseStatus = (typeof PARSE_STATUSES)[number];

export function isSymbolKind(value: string): value is SymbolKind {
  return (SYMBOL_KINDS as readonly string[]).includes(value);
}
