import { extname } from 'node:path';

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
  parser: 'none';
  parserAvailable: boolean;
  analysisLevel: LanguageAnalysisLevel;
  capabilities: LanguageCapabilities;
  limitations: readonly string[];
}

const INVENTORY_ONLY: LanguageCapabilities = {
  symbols: false,
  imports: false,
  exports: false,
  references: false,
};

function adapter(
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
    capabilities: INVENTORY_ONLY,
    limitations,
  };
}

export const LANGUAGE_ADAPTERS: readonly LanguageAdapter[] = [
  adapter('typescript', 'TypeScript', ['.ts', '.tsx', '.mts', '.cts']),
  adapter('javascript', 'JavaScript', ['.js', '.jsx', '.mjs', '.cjs']),
  adapter('python', 'Python', ['.py', '.pyi']),
  adapter('rust', 'Rust', ['.rs']),
  adapter('go', 'Go', ['.go']),
  adapter('c', 'C', ['.c', '.h']),
  adapter('cpp', 'C++', ['.cc', '.cpp', '.cxx', '.hpp', '.hxx', '.hh']),
  adapter('java', 'Java', ['.java']),
  adapter('html', 'HTML', ['.html', '.htm']),
  adapter('css', 'CSS', ['.css', '.scss', '.sass', '.less']),
  adapter('json', 'JSON', ['.json', '.jsonc']),
  adapter('yaml', 'YAML', ['.yaml', '.yml']),
  adapter('toml', 'TOML', ['.toml']),
  adapter('markdown', 'Markdown', ['.md', '.mdx', '.markdown']),
  adapter('shell', 'Shell', ['.sh', '.bash', '.zsh', '.fish']),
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
