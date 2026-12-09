import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import type { ProjectConfig } from '../../core/configuration/schema.js';
import type { GitProbe } from '../../core/git/probe.js';
import type { AppLogger } from '../../core/logging/logger.js';
import { classifyPath } from '../../core/genome/classify.js';
import { discoverProject, type ProjectDiscovery } from '../../core/genome/discovery.js';
import { detectLanguage } from '../../core/genome/languages.js';
import {
  walkProject,
  type SkipReason,
  type SkippedEntry,
  type WalkedFile,
} from '../../core/genome/walker.js';
import type { WhaleumDatabase } from '../../database/connection.js';
import { EventRepository } from '../../database/repositories/events.js';
import {
  FileRepository,
  type CountByKind,
  type InventoryFile,
} from '../../database/repositories/files.js';
import { IndexingJobRepository } from '../../database/repositories/indexing-jobs.js';
import { ProjectRepository } from '../../database/repositories/projects.js';
import { nowIso } from '../../shared/utils/time.js';

export interface ScanSummary {
  projectId: string;
  root: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  filesSeen: number;
  filesIndexed: number;
  filesAdded: number;
  filesChanged: number;
  filesUnchanged: number;
  filesRemoved: number;
  bytesIndexed: number;
  directoriesScanned: number;
  errors: number;
  kinds: CountByKind[];
  languages: ProjectDiscovery['languages'];
  skipped: Array<{ reason: SkipReason; count: number; examples: string[] }>;
  warnings: string[];
}

export interface ScanOptions {
  root: string;
  projectId: string;
  config: ProjectConfig;
  database: WhaleumDatabase;
  git?: GitProbe | null;
  logger?: AppLogger;
  trigger?: 'init' | 'manual' | 'reindex';
  dataDir?: string;
}

interface InspectedFile {
  entry: InventoryFile | null;
  skipped: SkippedEntry | null;
}

function isBinaryBuffer(buffer: Buffer): boolean {
  const maximum = Math.min(buffer.length, 8_192);
  for (let index = 0; index < maximum; index += 1) {
    if (buffer[index] === 0) {
      return true;
    }
  }
  return false;
}

async function inspectFile(file: WalkedFile): Promise<InspectedFile> {
  try {
    const content = await readFile(file.absolutePath);
    const isBinary = isBinaryBuffer(content);
    const language = detectLanguage(file.relativePath);
    const entry: InventoryFile = {
      path: file.relativePath,
      kind: classifyPath(file.relativePath, isBinary),
      language: language?.id ?? null,
      sizeBytes: file.sizeBytes,
      mtimeMs: file.mtimeMs,
      contentHash: createHash('sha256').update(content).digest('hex'),
      isBinary,
    };
    return { entry, skipped: null };
  } catch (error) {
    return {
      entry: null,
      skipped: {
        path: file.relativePath,
        reason: 'unreadable',
        detail: (error as Error).message,
      },
    };
  }
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  operation: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  const workers = Math.max(1, Math.min(concurrency, items.length || 1));
  let nextIndex = 0;

  await Promise.all(
    Array.from({ length: workers }, async () => {
      for (;;) {
        const index = nextIndex;
        nextIndex += 1;
        if (index >= items.length) {
          return;
        }
        const item = items[index];
        if (item !== undefined) {
          results[index] = await operation(item, index);
        }
      }
    }),
  );

  return results;
}

function summarizeSkipped(
  skipped: readonly SkippedEntry[],
): Array<{ reason: SkipReason; count: number; examples: string[] }> {
  const grouped = new Map<SkipReason, { count: number; examples: string[] }>();
  for (const entry of skipped) {
    const current = grouped.get(entry.reason) ?? { count: 0, examples: [] };
    current.count += 1;
    if (current.examples.length < 5) {
      current.examples.push(entry.path);
    }
    grouped.set(entry.reason, current);
  }
  return [...grouped.entries()]
    .map(([reason, value]) => ({ reason, ...value }))
    .sort((left, right) => right.count - left.count);
}

function isInsideRoot(root: string, candidate: string): string | null {
  const normalizedRoot = root.endsWith('/') ? root : `${root}/`;
  const normalizedCandidate = candidate.endsWith('/') ? candidate : `${candidate}/`;
  if (!normalizedCandidate.startsWith(normalizedRoot)) {
    return null;
  }
  const relative = normalizedCandidate.slice(normalizedRoot.length).replace(/\/$/, '');
  return relative.length > 0 ? relative : null;
}

export async function scanProject(options: ScanOptions): Promise<ScanSummary> {
  const startedAt = nowIso();
  const started = performance.now();
  const jobId = randomUUID();
  const jobs = new IndexingJobRepository(options.database);
  const filesRepository = new FileRepository(options.database);
  const projectsRepository = new ProjectRepository(options.database);
  const events = new EventRepository(options.database);

  jobs.start({
    id: jobId,
    projectId: options.projectId,
    mode: options.trigger === 'init' ? 'initial' : 'full',
    startedAt,
    metadata: { trigger: options.trigger ?? 'manual' },
  });
  options.logger?.debug({ projectId: options.projectId, jobId }, 'scan started');

  try {
    const additionalExcludes =
      options.dataDir === undefined
        ? []
        : ([isInsideRoot(options.root, options.dataDir)].filter(Boolean) as string[]);

    const walked = await walkProject({
      root: options.root,
      excludes: options.config.excludes,
      maxFileSizeBytes: options.config.indexing.maxFileSizeBytes,
      followSymlinks: options.config.indexing.followSymlinks,
      additionalExcludes,
    });

    const inspected = await mapWithConcurrency(
      walked.files,
      options.config.indexing.concurrency,
      inspectFile,
    );

    const entries = inspected
      .map((result) => result.entry)
      .filter((entry): entry is InventoryFile => entry !== null);
    const readFailures = inspected
      .map((result) => result.skipped)
      .filter((entry): entry is SkippedEntry => entry !== null);

    const inventory = filesRepository.replaceInventory(options.projectId, entries);
    const discovery = await discoverProject(options.root, walked.files);
    const finishedAt = nowIso();
    const durationMs = Math.max(0, commonDuration(started));
    const kinds = filesRepository.countByKind(options.projectId);
    const totals = filesRepository.totals(options.projectId);
    const skipped = summarizeSkipped([...walked.skipped, ...readFailures]);
    const errorCount = skipped
      .filter((entry) => entry.reason === 'unreadable')
      .reduce((total, entry) => total + entry.count, 0);

    const warnings = [...discovery.warnings];
    if (errorCount > 0) {
      warnings.push(`${errorCount} file(s) could not be read and were not indexed.`);
    }
    const tooLarge = skipped.find((entry) => entry.reason === 'too-large');
    if (tooLarge) {
      warnings.push(
        `${tooLarge.count} file(s) exceeded the ${options.config.indexing.maxFileSizeBytes}-byte scan limit.`,
      );
    }

    projectsRepository.updateAfterScan(options.projectId, {
      lastScanAt: finishedAt,
      gitBranch: options.git?.info?.branch ?? null,
      gitCommit: options.git?.info?.commit ?? null,
    });

    const summary: ScanSummary = {
      projectId: options.projectId,
      root: options.root,
      startedAt,
      finishedAt,
      durationMs,
      filesSeen: walked.files.length,
      filesIndexed: entries.length,
      filesAdded: inventory.added,
      filesChanged: inventory.changed,
      filesUnchanged: inventory.unchanged,
      filesRemoved: inventory.removed,
      bytesIndexed: totals.bytes,
      directoriesScanned: walked.directoriesScanned,
      errors: errorCount,
      kinds,
      languages: discovery.languages,
      skipped,
      warnings,
    };

    jobs.finish({
      id: jobId,
      status: 'completed',
      finishedAt,
      filesSeen: summary.filesSeen,
      filesIndexed: summary.filesIndexed,
      errors: summary.errors,
      metadata: {
        added: summary.filesAdded,
        changed: summary.filesChanged,
        removed: summary.filesRemoved,
        durationMs,
      },
    });
    events.record({
      projectId: options.projectId,
      type: 'scan.completed',
      timestamp: finishedAt,
      commitHash: options.git?.info?.commit ?? null,
      metadata: {
        filesSeen: summary.filesSeen,
        filesIndexed: summary.filesIndexed,
        added: summary.filesAdded,
        changed: summary.filesChanged,
        removed: summary.filesRemoved,
      },
      result: 'success',
      durationMs,
    });
    options.logger?.debug({ jobId, durationMs, files: summary.filesIndexed }, 'scan completed');
    return summary;
  } catch (error) {
    const finishedAt = nowIso();
    const durationMs = Math.max(0, commonDuration(started));
    try {
      jobs.finish({
        id: jobId,
        status: 'failed',
        finishedAt,
        filesSeen: 0,
        filesIndexed: 0,
        errors: 1,
        metadata: { message: (error as Error).message },
      });
      events.record({
        projectId: options.projectId,
        type: 'scan.failed',
        timestamp: finishedAt,
        metadata: { message: (error as Error).message },
        result: 'failure',
        durationMs,
      });
    } catch {
      // Preserve the original scan failure.
    }
    options.logger?.error({ err: error, jobId }, 'scan failed');
    throw error;
  }
}

function commonDuration(started: number): number {
  return performance.now() - started;
}
