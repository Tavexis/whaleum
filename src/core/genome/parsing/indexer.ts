import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { AppLogger } from '../../logging/logger.js';
import type { WhaleumDatabase } from '../../../database/connection.js';
import { DependencyRepository, type DependencyCounts } from '../../../database/repositories/dependencies.js';
import { FileRepository } from '../../../database/repositories/files.js';
import {
  ParseStateRepository,
  type ParseStateCounts,
} from '../../../database/repositories/parse-state.js';
import { SymbolRepository } from '../../../database/repositories/symbols.js';
import { languageById } from '../languages.js';
import { UnsupportedError } from '../../../shared/errors.js';
import type { DependencyKind, DependencyResolution } from '../../../shared/genome.js';
import { truncate } from '../../../shared/utils/text.js';
import { nowIso } from '../../../shared/utils/time.js';
import { extractFromSource } from './extract.js';
import {
  GRAMMAR_SPECS,
  PARSER_VERSION,
  grammarForPath,
  type GrammarId,
} from './grammars.js';
import { createResolutionContext, resolveImport } from './resolve.js';
import { ensureParserRuntime, getGrammar, getParserRuntimeStatus } from './runtime.js';

export type GenomeIndexMode = 'incremental' | 'full';

export interface GenomeIndexOptions {
  root: string;
  projectId: string;
  database: WhaleumDatabase;
  mode: GenomeIndexMode;
  logger?: AppLogger;
}

export interface GenomeLanguageSummary {
  language: string;
  name: string;
  files: number;
  parsed: number;
  unsupported: number;
  failed: number;
  symbols: number;
  dependencies: number;
}

export interface GenomeIndexFailure {
  path: string;
  message: string;
}

export interface GenomeIndexSummary {
  mode: GenomeIndexMode;
  parserVersion: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  filesConsidered: number;
  filesParsed: number;
  filesUnchanged: number;
  filesUnsupported: number;
  filesFailed: number;
  filesRemoved: number;
  symbolsIndexed: number;
  dependenciesIndexed: number;
  totals: {
    symbols: number;
    dependencies: DependencyCounts;
    parse: ParseStateCounts;
  };
  languages: GenomeLanguageSummary[];
  failures: GenomeIndexFailure[];
  warnings: string[];
}

interface CodeFile {
  path: string;
  language: string;
  contentHash: string;
}

export async function indexGenome(options: GenomeIndexOptions): Promise<GenomeIndexSummary> {
  const startedAt = nowIso();
  const started = performance.now();
  const filesRepository = new FileRepository(options.database);
  const symbols = new SymbolRepository(options.database);
  const dependencies = new DependencyRepository(options.database);
  const parseStates = new ParseStateRepository(options.database);

  const allFiles = filesRepository.list(options.projectId);
  const codeFiles: CodeFile[] = [];
  for (const file of allFiles) {
    if (file.isBinary || file.language === null) {
      continue;
    }
    if (file.kind !== 'source' && file.kind !== 'test') {
      continue;
    }
    codeFiles.push({
      path: file.path,
      language: file.language,
      contentHash: file.contentHash,
    });
  }
  const codePaths = new Set(codeFiles.map((file) => file.path));
  const runtimeStatus = getParserRuntimeStatus();
  const availableGrammarIds = new Set<GrammarId>(
    runtimeStatus.grammars.filter((grammar) => grammar.available).map((grammar) => grammar.id),
  );
  const grammarAvailability = new Map(
    GRAMMAR_SPECS.map((grammar) => [grammar.id, availableGrammarIds.has(grammar.id)]),
  );

  const requiresParser = codeFiles.some((file) => grammarForPath(file.path) !== null);
  if (requiresParser && !runtimeStatus.runtimeAvailable) {
    throw new UnsupportedError(
      runtimeStatus.reason ?? 'The Tree-sitter parser runtime is not available.',
      {
        details: runtimeStatus,
        hint: 'Run pnpm install to restore parser dependencies, then run whaleum doctor.',
      },
    );
  }

  // Validate every available grammar before modifying the database. A broken grammar or query
  // should fail the command without destroying a previously usable index.
  if (requiresParser) {
    await ensureParserRuntime();
    for (const grammar of GRAMMAR_SPECS) {
      if (grammarAvailability.get(grammar.id) === true) {
        await getGrammar(grammar);
      }
    }
  }

  const existingStates = new Map(
    parseStates.list(options.projectId).map((state) => [state.path, state]),
  );
  const removedPaths =
    options.mode === 'full'
      ? []
      : [...existingStates.keys()].filter((path) => !codePaths.has(path));

  let filesParsed = 0;
  let filesUnchanged = 0;
  let filesUnsupported = 0;
  let filesFailed = 0;
  let filesRemoved = 0;
  let symbolsIndexed = 0;
  let dependenciesIndexed = 0;
  let syntaxErrorFiles = 0;
  const failures: GenomeIndexFailure[] = [];

  if (options.mode === 'full') {
    options.database.transaction(() => {
      symbols.deleteAll(options.projectId);
      dependencies.deleteAll(options.projectId);
      parseStates.deleteAll(options.projectId);
    });
    existingStates.clear();
  } else {
    for (const path of removedPaths) {
      options.database.transaction(() => {
        symbols.deleteForPath(options.projectId, path);
        dependencies.deleteForPath(options.projectId, path);
        parseStates.delete(options.projectId, path);
      });
      filesRemoved += 1;
    }
  }

  const resolutionContext = await createResolutionContext(
    options.root,
    allFiles.map((file) => file.path),
  );

  for (const file of codeFiles) {
    const grammar = grammarForPath(file.path);
    const previous = existingStates.get(file.path);
    if (grammar === null) {
      if (
        previous !== undefined &&
        previous.contentHash === file.contentHash &&
        previous.parser === 'none' &&
        previous.parserVersion === PARSER_VERSION &&
        previous.status === 'unsupported'
      ) {
        filesUnchanged += 1;
        continue;
      }
      parseStates.upsert(options.projectId, {
        path: file.path,
        contentHash: file.contentHash,
        language: file.language,
        parser: 'none',
        parserVersion: PARSER_VERSION,
        status: 'unsupported',
        symbolsCount: 0,
        dependenciesCount: 0,
        syntaxErrors: 0,
        parsedAt: nowIso(),
        error: 'No syntax-level parser is available for this language in this release.',
      });
      filesUnsupported += 1;
      continue;
    }

    if (grammarAvailability.get(grammar.id) !== true) {
      parseStates.upsert(options.projectId, {
        path: file.path,
        contentHash: file.contentHash,
        language: file.language,
        parser: grammar.parser,
        parserVersion: PARSER_VERSION,
        status: 'unsupported',
        symbolsCount: 0,
        dependenciesCount: 0,
        syntaxErrors: 0,
        parsedAt: nowIso(),
        error: `The ${grammar.name} grammar file is missing from the installation.`,
      });
      filesUnsupported += 1;
      continue;
    }

    const stale =
      previous === undefined ||
      previous.contentHash !== file.contentHash ||
      previous.language !== file.language ||
      previous.parser !== grammar.parser ||
      previous.parserVersion !== PARSER_VERSION ||
      previous.status === 'failed';
    if (!stale) {
      filesUnchanged += 1;
      continue;
    }

    try {
      const content = await readFile(join(options.root, file.path), 'utf8');
      const loaded = await getGrammar(grammar);
      const extraction = await extractFromSource(loaded, content);
      const resolvedDependencies = extraction.imports.map((dependency) =>
        resolveImport(resolutionContext, file.language, file.path, dependency),
      );

      const timestamp = nowIso();
      options.database.transaction(() => {
        symbols.replaceForPath(
          options.projectId,
          file.path,
          extraction.symbols.map((symbol) => ({
            path: file.path,
            language: file.language,
            kind: symbol.kind,
            name: symbol.name,
            qualifiedName: symbol.qualifiedName,
            signature: symbol.signature,
            startLine: symbol.startLine,
            startColumn: symbol.startColumn,
            endLine: symbol.endLine,
            endColumn: symbol.endColumn,
            isExported: symbol.isExported,
            exportEvidence: symbol.exportEvidence,
            metadata: symbol.metadata,
          })),
          timestamp,
        );
        dependencies.replaceForPath(
          options.projectId,
          file.path,
          resolvedDependencies.map((dependency) => ({
            fromPath: file.path,
            toPath: dependency.toPath,
            specifier: dependency.specifier,
            kind: dependency.kind as DependencyKind,
            language: file.language,
            resolution: dependency.resolution as DependencyResolution,
            isExternal: dependency.isExternal,
            evidence: dependency.evidence,
          })),
          timestamp,
        );
        parseStates.upsert(options.projectId, {
          path: file.path,
          contentHash: file.contentHash,
          language: file.language,
          parser: grammar.parser,
          parserVersion: PARSER_VERSION,
          status: 'parsed',
          symbolsCount: extraction.symbols.length,
          dependenciesCount: resolvedDependencies.length,
          syntaxErrors: extraction.syntaxErrors,
          parsedAt: timestamp,
          error:
            extraction.syntaxErrors > 0
              ? `${extraction.syntaxErrors} syntax error node(s); extraction may be incomplete.`
              : null,
        });
      });
      filesParsed += 1;
      symbolsIndexed += extraction.symbols.length;
      dependenciesIndexed += resolvedDependencies.length;
      if (extraction.syntaxErrors > 0) {
        syntaxErrorFiles += 1;
      }
    } catch (error) {
      filesFailed += 1;
      const message = truncate((error as Error).message, 1_000);
      if (failures.length < 10) {
        failures.push({ path: file.path, message });
      }
      options.database.transaction(() => {
        symbols.deleteForPath(options.projectId, file.path);
        dependencies.deleteForPath(options.projectId, file.path);
        parseStates.upsert(options.projectId, {
          path: file.path,
          contentHash: file.contentHash,
          language: file.language,
          parser: grammar.parser,
          parserVersion: PARSER_VERSION,
          status: 'failed',
          symbolsCount: 0,
          dependenciesCount: 0,
          syntaxErrors: 0,
          parsedAt: nowIso(),
          error: message,
        });
      });
      options.logger?.warn({ path: file.path, err: error }, 'genome parsing failed for file');
    }
  }

  const parse = parseStates.counts(options.projectId);
  const dependencyTotals = dependencies.counts(options.projectId);
  const symbolTotalsByLanguage = new Map(
    symbols.countsByLanguage(options.projectId).map((entry) => [entry.language, entry.symbols]),
  );
  const dependencyTotalsByLanguage = new Map(
    dependencies
      .countsByLanguage(options.projectId)
      .map((entry) => [entry.language, entry.dependencies]),
  );
  const filesByLanguage = new Map<string, number>();
  for (const file of codeFiles) {
    filesByLanguage.set(file.language, (filesByLanguage.get(file.language) ?? 0) + 1);
  }
  const stateCountsByLanguage = new Map<
    string,
    { parsed: number; unsupported: number; failed: number }
  >();
  for (const state of parseStates.list(options.projectId)) {
    const entry = stateCountsByLanguage.get(state.language) ?? {
      parsed: 0,
      unsupported: 0,
      failed: 0,
    };
    if (state.status === 'parsed') {
      entry.parsed += 1;
    } else if (state.status === 'unsupported') {
      entry.unsupported += 1;
    } else {
      entry.failed += 1;
    }
    stateCountsByLanguage.set(state.language, entry);
  }

  const languages: GenomeLanguageSummary[] = [...filesByLanguage.entries()]
    .map(([language, files]) => {
      const counts = stateCountsByLanguage.get(language) ?? {
        parsed: 0,
        unsupported: 0,
        failed: 0,
      };
      return {
        language,
        name: languageById(language)?.name ?? language,
        files,
        parsed: counts.parsed,
        unsupported: counts.unsupported,
        failed: counts.failed,
        symbols: symbolTotalsByLanguage.get(language) ?? 0,
        dependencies: dependencyTotalsByLanguage.get(language) ?? 0,
      };
    })
    .sort((left, right) => right.files - left.files || left.name.localeCompare(right.name));

  const warnings: string[] = [];
  if (parse.failed > 0) {
    warnings.push(`${parse.failed} file(s) could not be parsed; see 'whaleum status' for details.`);
  }
  if (syntaxErrorFiles > 0) {
    warnings.push(
      `${syntaxErrorFiles} parsed file(s) contain syntax errors; extraction may be incomplete.`,
    );
  }
  if (parse.unsupported > 0) {
    warnings.push(
      `${parse.unsupported} source/test file(s) have no syntax parser in this release and were reported as unsupported.`,
    );
  }
  if (dependencyTotals.unresolved > 0) {
    warnings.push(
      `${dependencyTotals.unresolved} import(s) could not be resolved; use 'whaleum dependencies' to inspect them.`,
    );
  }
  warnings.push(
    'Syntax-level analysis only: call graphs, reference graphs, and type-aware resolution are not implemented.',
  );

  const finishedAt = nowIso();
  const durationMs = Math.max(0, performance.now() - started);
  options.logger?.debug(
    {
      mode: options.mode,
      filesParsed,
      filesUnchanged,
      symbols: symbolsIndexed,
      dependencies: dependenciesIndexed,
    },
    'genome indexing completed',
  );

  return {
    mode: options.mode,
    parserVersion: PARSER_VERSION,
    startedAt,
    finishedAt,
    durationMs,
    filesConsidered: codeFiles.length,
    filesParsed,
    filesUnchanged,
    filesUnsupported,
    filesFailed,
    filesRemoved,
    symbolsIndexed,
    dependenciesIndexed,
    totals: {
      symbols: symbols.total(options.projectId),
      dependencies: dependencyTotals,
      parse,
    },
    languages,
    failures,
    warnings,
  };
}
