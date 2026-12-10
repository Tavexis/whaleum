import { extname } from 'node:path';

import {
  LANGUAGES_WITH_SYNTAX_SUPPORT,
  type GrammarId,
} from './parsing/grammars.js';

export type LanguageAnalysisLevel = 'inventory-only' | 'syntax' | 'semantic';

export interface LanguageCapabilities {
  symbols: boolean;
  imports: boolean;
  exports: boolean;
  references: boolean;
}

export interface LanguageAdapter {
  id: string;
  name: string;
  extensions: readonly string[];
  parser: 'none' | 'tree-sitter-wasm';
  parserAvailable: boolean;
  analysisLevel: LanguageAnalysisLevel;
  capabilities: LanguageCapabilities;
  limitations: readonly string[];
}

const SYNTAX_CAPABILITIES: LanguageCapabilities = {
  symbols: true,
  imports: true,
  exports: true,
  references: false,
};

function syntaxAdapter(
  id: GrammarId,
  name: string,
  extensions: readonly string[],
  limitations: readonly string[],
): LanguageAdapter {
  return {
    id,
    name,
    extensions,
    parser: 'tree-sitter-wasm',
    parserAvailable: true,
    analysisLevel: 'syntax',
    capabilities: SYNTAX_CAPABILITIES,
    limitations: [
      'Syntax-level analysis only: call graphs, reference graphs, and type-aware resolution are not implemented.',
      ...limitations,
    ],
  };
}

function inventoryAdapter(
  id: string,
  name: string,
  extensions: readonly string[],
  limitations: readonly string[] = [
    'Inventory-only in this release; AST parsing is not yet available.',
  ],
): LanguageAdapter {
  return {
    id,
    name,
    extensions,
    parser: 'none',
    parserAvailable: false,
    analysisLevel: 'inventory-only',
    capabilities: {
      symbols: false,
      imports: false,
      exports: false,
      references: false,
    },
    limitations,
  };
}

export const LANGUAGE_ADAPTERS: readonly LanguageAdapter[] = [
  syntaxAdapter('typescript', 'TypeScript', ['.ts', '.mts', '.cts'], [
    'tsconfig path aliases and project references are not resolved.',
    'Fields, local variables, and macro-generated declarations are not extracted.',
  ]),
  syntaxAdapter('tsx', 'TypeScript (TSX)', ['.tsx'], [
    'tsconfig path aliases and project references are not resolved.',
    'JSX elements and component props are not modelled as symbols.',
    'Fields, local variables, and macro-generated declarations are not extracted.',
  ]),
  syntaxAdapter('javascript', 'JavaScript', ['.js', '.jsx', '.mjs', '.cjs'], [
    'CommonJS require() is recognised for literal strings; dynamic require() and computed specifiers are not resolved.',
    'Fields, local variables, and macro-generated declarations are not extracted.',
  ]),
  syntaxAdapter('python', 'Python', ['.py', '.pyi'], [
    'Installed distributions and virtual environments are not inspected; unresolved absolute imports are labelled external.',
    'Module-level assignments and dynamically created attributes are not extracted.',
  ]),
  syntaxAdapter('go', 'Go', ['.go'], [
    'Imports resolve to the project module path when declared in go.mod; package directories map to a representative file.',
    'Build tags and generated files are not evaluated.',
  ]),
  syntaxAdapter('rust', 'Rust', ['.rs'], [
    'crate/self/super module paths resolve within the source tree; Cargo dependencies are labelled external without inspection.',
    'Macro-generated items and cfg-gated code are not evaluated.',
  ]),
  syntaxAdapter('java', 'Java', ['.java'], [
    'Imports resolve to matching .java paths; classpath archives are not inspected.',
    'Fields, annotations, generated sources, and wildcard imports are not fully analysed.',
  ]),
  syntaxAdapter('c', 'C', ['.c', '.h'], [
    'Quoted includes resolve against the file inventory; angle-bracket includes are labelled external.',
    'Preprocessor conditionals, macros, function prototypes, and generated declarations are not fully evaluated.',
  ]),
  syntaxAdapter('cpp', 'C++', ['.cc', '.cpp', '.cxx', '.hpp', '.hxx', '.hh'], [
    'Quoted includes resolve against the file inventory; angle-bracket includes are labelled external.',
    'Templates, macros, namespaces used only in qualified names, and preprocessor conditionals are not fully evaluated.',
  ]),
  inventoryAdapter('html', 'HTML', ['.html', '.htm']),
  inventoryAdapter('css', 'CSS', ['.css', '.scss', '.sass', '.less']),
  inventoryAdapter('json', 'JSON', ['.json', '.jsonc']),
  inventoryAdapter('yaml', 'YAML', ['.yaml', '.yml']),
  inventoryAdapter('toml', 'TOML', ['.toml']),
  inventoryAdapter('markdown', 'Markdown', ['.md', '.mdx', '.markdown']),
  inventoryAdapter('shell', 'Shell', ['.sh', '.bash', '.zsh', '.fish']),
];

const EXTENSION_INDEX = new Map<string, LanguageAdapter>();
for (const language of LANGUAGE_ADAPTERS) {
  for (const extension of language.extensions) {
    EXTENSION_INDEX.set(extension, language);
  }
}

export const CODE_LANGUAGE_IDS = new Set([
  'typescript',
  'javascript',
  'python',
  'rust',
  'go',
  'c',
  'cpp',
  'java',
  'html',
  'css',
  'shell',
]);

export function detectLanguage(filePath: string): LanguageAdapter | null {
  const extension = extname(filePath).toLowerCase();
  if (extension.length === 0) {
    return null;
  }
  return EXTENSION_INDEX.get(extension) ?? null;
}

export function languageById(id: string): LanguageAdapter | null {
  return LANGUAGE_ADAPTERS.find((language) => language.id === id) ?? null;
}

export function supportedExtensions(): string[] {
  return [...EXTENSION_INDEX.keys()].sort();
}

export function isSyntaxSupported(languageId: string): boolean {
  return LANGUAGES_WITH_SYNTAX_SUPPORT.has(languageId);
}
