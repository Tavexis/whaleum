import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import Parser from 'web-tree-sitter';

import { UnsupportedError } from '../../../shared/errors.js';
import {
  GRAMMAR_SPECS,
  PARSER_GRAMMAR_PACKAGE,
  PARSER_RUNTIME,
  PARSER_VERSION,
  type GrammarId,
  type GrammarSpec,
} from './grammars.js';

export interface GrammarAvailability {
  id: GrammarId;
  name: string;
  wasmFile: string;
  available: boolean;
}

export interface ParserRuntimeStatus {
  available: boolean;
  runtimeAvailable: boolean;
  runtimeVersion: string;
  grammarVersion: string;
  parserVersion: string;
  grammars: GrammarAvailability[];
  missingGrammars: string[];
  reason: string | null;
}

export interface LoadedGrammar {
  spec: GrammarSpec;
  language: Parser.Language;
  parser: Parser;
  definitionQuery: Parser.Query;
  importQuery: Parser.Query;
}

const require = createRequire(import.meta.url);
const pathCache = new Map<string, string | null>();

function resolvePackageDirectory(packageName: string): string | null {
  const cached = pathCache.get(packageName);
  if (cached !== undefined) {
    return cached;
  }
  let directory: string | null;
  try {
    directory = dirname(require.resolve(`${packageName}/package.json`));
  } catch {
    directory = null;
  }
  pathCache.set(packageName, directory);
  return directory;
}

export function grammarWasmDirectory(): string | null {
  const packageDirectory = resolvePackageDirectory('tree-sitter-wasms');
  return packageDirectory === null ? null : join(packageDirectory, 'out');
}

function webTreeSitterDirectory(): string | null {
  return resolvePackageDirectory('web-tree-sitter');
}

/**
 * Reports parser availability without loading or executing WebAssembly.
 * Used by `doctor` so diagnostics stay fast and side-effect free.
 */
export function getParserRuntimeStatus(): ParserRuntimeStatus {
  const runtimeDirectory = webTreeSitterDirectory();
  const runtimeWasm = runtimeDirectory === null ? null : join(runtimeDirectory, 'tree-sitter.wasm');
  const wasmDirectory = grammarWasmDirectory();
  const runtimeAvailable =
    runtimeDirectory !== null && runtimeWasm !== null && existsSync(runtimeWasm);
  const grammars = GRAMMAR_SPECS.map((spec) => {
    const available =
      wasmDirectory !== null && existsSync(join(wasmDirectory, spec.wasmFile));
    return {
      id: spec.id,
      name: spec.name,
      wasmFile: spec.wasmFile,
      available,
    };
  });
  const missingGrammars = grammars.filter((grammar) => !grammar.available).map((grammar) => grammar.name);
  let reason: string | null = null;
  if (!runtimeAvailable) {
    reason = 'The web-tree-sitter runtime wasm file is missing. Run pnpm install to restore dependencies.';
  } else if (missingGrammars.length > 0) {
    reason = `Missing grammar wasm file(s): ${missingGrammars.join(', ')}.`;
  }
  return {
    available: runtimeAvailable && missingGrammars.length === 0,
    runtimeAvailable,
    runtimeVersion: PARSER_RUNTIME,
    grammarVersion: PARSER_GRAMMAR_PACKAGE,
    parserVersion: PARSER_VERSION,
    grammars,
    missingGrammars,
    reason,
  };
}

let initialization: Promise<void> | null = null;
const loadedGrammars = new Map<GrammarId, Promise<LoadedGrammar>>();

async function initializeParserRuntime(): Promise<void> {
  if (initialization !== null) {
    return initialization;
  }
  const runtimeDirectory = webTreeSitterDirectory();
  if (runtimeDirectory === null) {
    throw new UnsupportedError(
      'The web-tree-sitter runtime is not installed, so syntax-level indexing is unavailable.',
      {
        details: { expectedPackage: 'web-tree-sitter' },
        hint: 'Run pnpm install, then retry.',
      },
    );
  }
  const runtimeWasm = join(runtimeDirectory, 'tree-sitter.wasm');
  if (!existsSync(runtimeWasm)) {
    throw new UnsupportedError(
      `The web-tree-sitter runtime wasm file is missing at '${runtimeWasm}'.`,
      {
        details: { runtimeWasm },
        hint: 'Run pnpm install to restore the parser runtime.',
      },
    );
  }
  initialization = Parser.init({
    locateFile: (fileName: string) => join(runtimeDirectory, fileName),
  }).catch((error: unknown) => {
    initialization = null;
    throw new UnsupportedError(
      `The Tree-sitter WebAssembly runtime could not be initialized: ${(error as Error).message}`,
      {
        cause: error,
        details: { runtimeWasm },
        hint: 'Reinstall dependencies and run whaleum doctor.',
      },
    );
  });
  return initialization;
}

async function loadGrammar(spec: GrammarSpec): Promise<LoadedGrammar> {
  const wasmDirectory = grammarWasmDirectory();
  if (wasmDirectory === null) {
    throw new UnsupportedError(
      'The tree-sitter grammar package is not installed, so syntax-level indexing is unavailable.',
      {
        details: { expectedPackage: 'tree-sitter-wasms' },
        hint: 'Run pnpm install, then retry.',
      },
    );
  }
  const wasmPath = join(wasmDirectory, spec.wasmFile);
  if (!existsSync(wasmPath)) {
    throw new UnsupportedError(`The ${spec.name} grammar file is missing at '${wasmPath}'.`, {
      details: { wasmPath, grammar: spec.id },
      hint: 'Run pnpm install to restore the grammar files.',
    });
  }
  await initializeParserRuntime();
  try {
    const language = await Parser.Language.load(wasmPath);
    const parser = new Parser();
    parser.setLanguage(language);
    return {
      spec,
      language,
      parser,
      definitionQuery: language.query(spec.definitionQuery),
      importQuery: language.query(spec.importQuery),
    };
  } catch (error) {
    throw new UnsupportedError(
      `The ${spec.name} grammar could not be loaded from '${wasmPath}': ${(error as Error).message}`,
      {
        cause: error,
        details: { wasmPath, grammar: spec.id },
        hint: 'Run whaleum doctor to verify parser availability.',
      },
    );
  }
}

export async function ensureParserRuntime(): Promise<void> {
  await initializeParserRuntime();
}

export async function getGrammar(spec: GrammarSpec): Promise<LoadedGrammar> {
  let promise = loadedGrammars.get(spec.id);
  if (promise === undefined) {
    promise = loadGrammar(spec);
    loadedGrammars.set(spec.id, promise);
    // Do not cache a rejected load; the next command or file can retry after a repair.
    promise.catch(() => loadedGrammars.delete(spec.id));
  }
  return promise;
}

export function getPARSER_VERSION(): string {
  return PARSER_VERSION;
}
