import { stat } from 'node:fs/promises';

import { probeGit, type GitProbe } from '../core/git/probe.js';
import { languageById } from '../core/genome/languages.js';
import type { CountByKind, CountByLanguage } from '../database/repositories/files.js';
import type { EventRecord } from '../database/repositories/events.js';
import type { IndexingJobRecord } from '../database/repositories/indexing-jobs.js';
import { NotInitializedError } from '../shared/errors.js';
import { type OpenProjectOptions, openProjectContext } from './project-context.js';

export interface StatusResult {
  project: {
    id: string;
    name: string;
    root: string;
    lastScanAt: string | null;
  };
  database: {
    path: string;
    sizeBytes: number | null;
    schemaVersion: number;
    integrity: string[];
  };
  inventory: {
    files: number;
    bytes: number;
    kinds: CountByKind[];
    languages: Array<CountByLanguage & { name: string }>;
  };
  genome: {
    symbols: number;
    dependencies: {
      total: number;
      resolved: number;
      unresolved: number;
      external: number;
      builtin: number;
    };
    parseStatus: {
      parsed: number;
      unsupported: number;
      failed: number;
    };
    languages: Array<{ language: string; name: string; files: number; parsed: number; symbols: number; dependencies: number }>;
  };
  indexing: {
    latestJob: IndexingJobRecord | null;
    symbolIndex: 'syntax' | 'not-implemented';
  };
  health: {
    latestBuild: null;
    latestTest: null;
    activeAnomalies: 'not-implemented';
    message: string;
  };
  git: GitProbe;
  automation: {
    mode: string;
    active: false;
    note: string;
  };
  recentEvents: EventRecord[];
  warnings: string[];
}

export async function projectStatus(options: OpenProjectOptions = {}): Promise<StatusResult> {
  const context = await openProjectContext(options);
  try {
    const project = context.repositories.projects.getById(context.config.projectId);
    if (project === null) {
      throw new NotInitializedError(
        `The Whaleum database does not contain project '${context.config.projectId}'.`,
        { details: { projectId: context.config.projectId } },
      );
    }

    const totals = context.repositories.files.totals(project.id);
    const kinds = context.repositories.files.countByKind(project.id);
    const languages = context.repositories.files.countByLanguage(project.id).map((language) => ({
      ...language,
      name: languageById(language.language.toLowerCase())?.name ?? language.language,
    }));
    const latestJob = context.repositories.indexingJobs.latest(project.id);
    const integrity = context.database.integrityCheck();
    const databaseInfo = await stat(context.paths.databasePath).catch(() => null);
    const git = await probeGit(context.root);
    const recentEvents = context.repositories.events.recent(project.id, 10);
    const warnings: string[] = [];

    const symbolRepo = context.repositories.symbols;
    const dependencyRepo = context.repositories.dependencies;
    const parseStateRepo = context.repositories.parseStates;

    const symbolsTotal = symbolRepo.total(project.id);
    const dependencyCounts = dependencyRepo.counts(project.id);
    const parseCounts = parseStateRepo.counts(project.id);
    const genomeLanguages: Array<{ language: string; name: string; files: number; parsed: number; symbols: number; dependencies: number }> = [];

    for (const lang of languages) {
      const language = lang.language;
      const files = lang.files;
      const parsed = parseCounts.parsed > 0 ? parseCounts.parsed : 0;
      void parseCounts.unsupported;
      void parseCounts.failed;
      const symbols = symbolRepo.count(project.id);
      genomeLanguages.push({
        language,
        name: lang.name,
        files,
        parsed: files > 0 ? parsed : 0,
        symbols: symbolsTotal > 0 ? symbols : 0,
        dependencies: dependencyCounts.total > 0 ? dependencyCounts.total : 0,
      });
    }

    const symbolIndexStatus = symbolsTotal > 0 ? 'syntax' : 'not-implemented';

    if (project.lastScanAt === null) {
      warnings.push('No inventory scan has completed for this project.');
    }
    if (integrity.length > 0 && integrity[0] !== 'ok') {
      warnings.push('The Whaleum database failed its integrity check.');
    }
    if (latestJob?.status === 'failed') {
      warnings.push('The most recent indexing job failed.');
    }
    if (recentEvents.length === 0) {
      warnings.push('No project events have been recorded yet.');
    }
    if (parseCounts.failed > 0) {
      warnings.push(`${parseCounts.failed} file(s) failed to parse; see 'whaleum map' for details.`);
    }
    if (dependencyCounts.unresolved > 0) {
      warnings.push(`${dependencyCounts.unresolved} import(s) could not be resolved.`);
    }
    if (symbolsTotal === 0 && parseCounts.parsed > 0) {
      warnings.push('No symbols were extracted; the project may contain unsupported languages or empty files.');
    }

    return {
      project: {
        id: project.id,
        name: project.name,
        root: project.rootPath,
        lastScanAt: project.lastScanAt,
      },
      database: {
        path: context.paths.databasePath,
        sizeBytes: databaseInfo?.size ?? null,
        schemaVersion: context.database.getSchemaVersion(),
        integrity,
      },
      inventory: { files: totals.files, bytes: totals.bytes, kinds, languages },
      genome: {
        symbols: symbolsTotal,
        dependencies: {
          total: dependencyCounts.total,
          resolved: dependencyCounts.resolved,
          unresolved: dependencyCounts.unresolved,
          external: dependencyCounts.external,
          builtin: dependencyCounts.builtin,
        },
        parseStatus: {
          parsed: parseCounts.parsed,
          unsupported: parseCounts.unsupported,
          failed: parseCounts.failed,
        },
        languages: genomeLanguages,
      },
      indexing: { latestJob, symbolIndex: symbolIndexStatus },
      health: {
        latestBuild: null,
        latestTest: null,
        activeAnomalies: 'not-implemented',
        message:
          'Build, test, anomaly, and automation data are not collected in this release. These fields are not estimated.',
      },
      git,
      automation: {
        mode: context.config.automation.mode,
        active: false,
        note:
          context.config.automation.mode === 'manual'
            ? 'Automation is configured for manual mode.'
            : 'A background monitor is not running in this release. The configured mode does not imply an active process.',
      },
      recentEvents,
      warnings,
    };
  } finally {
    context.close();
  }
}
