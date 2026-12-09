import { join } from 'node:path';

import { probeGit, type GitProbe } from '../core/git/probe.js';
import {
  discoverProject,
  type EvidenceItem,
  type LanguageSummary,
} from '../core/genome/discovery.js';
import type { WalkedFile } from '../core/genome/walker.js';
import type { CountByKind } from '../database/repositories/files.js';
import { NotInitializedError } from '../shared/errors.js';
import { type OpenProjectOptions, openProjectContext } from './project-context.js';

export interface InspectResult {
  project: {
    id: string;
    name: string;
    root: string;
    configPath: string;
    databasePath: string;
    dataDir: string;
    createdAt: string;
    updatedAt: string;
    lastScanAt: string | null;
  };
  git: GitProbe;
  totals: { files: number; bytes: number };
  kinds: CountByKind[];
  languages: LanguageSummary[];
  structure: {
    manifests: string[];
    configFiles: string[];
    sourceDirectories: string[];
    testDirectories: string[];
    documentationDirectories: string[];
    workspacePackages: string[];
  };
  packageManagers: EvidenceItem[];
  buildSystems: EvidenceItem[];
  frameworks: EvidenceItem[];
  analysis: {
    inventory: 'complete' | 'empty';
    symbols: 'not-implemented';
    limitations: string[];
  };
  excludes: string[];
}

export async function inspectProject(options: OpenProjectOptions = {}): Promise<InspectResult> {
  const context = await openProjectContext(options);
  try {
    const project = context.repositories.projects.getById(context.config.projectId);
    if (project === null) {
      throw new NotInitializedError(
        `The Whaleum database does not contain project '${context.config.projectId}'.`,
        {
          details: {
            projectId: context.config.projectId,
            databasePath: context.paths.databasePath,
          },
          hint: `Remove '${context.paths.projectConfigPath}' and run 'whaleum init' again.`,
        },
      );
    }

    const records = context.repositories.files.list(project.id);
    const walked: WalkedFile[] = records.map((record) => ({
      absolutePath: join(context.root, record.path),
      relativePath: record.path,
      sizeBytes: record.sizeBytes,
      mtimeMs: record.mtimeMs,
      isSymlink: false,
    }));
    const discovery = await discoverProject(context.root, walked);
    const git = await probeGit(context.root);
    const totals = context.repositories.files.totals(project.id);

    return {
      project: {
        id: project.id,
        name: project.name,
        root: project.rootPath,
        configPath: context.paths.projectConfigPath,
        databasePath: context.paths.databasePath,
        dataDir: context.dataDir,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        lastScanAt: project.lastScanAt,
      },
      git,
      totals,
      kinds: context.repositories.files.countByKind(project.id),
      languages: discovery.languages,
      structure: {
        manifests: discovery.manifests,
        configFiles: discovery.configFiles,
        sourceDirectories: discovery.sourceDirectories,
        testDirectories: discovery.testDirectories,
        documentationDirectories: discovery.documentationDirectories,
        workspacePackages: discovery.workspacePackages,
      },
      packageManagers: discovery.packageManagers,
      buildSystems: discovery.buildSystems,
      frameworks: discovery.frameworks,
      analysis: {
        inventory: totals.files > 0 ? 'complete' : 'empty',
        symbols: 'not-implemented',
        limitations: [
          'File inventory is complete for files within the configured limits.',
          'Symbol, import, call, and reference graphs are not implemented in Phase 1.',
          'Framework detection uses manifest and configuration evidence; it does not prove runtime usage.',
        ],
      },
      excludes: context.config.excludes,
    };
  } finally {
    context.close();
  }
}
