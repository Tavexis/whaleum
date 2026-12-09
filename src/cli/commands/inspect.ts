import type { Command } from 'commander';

import { inspectProject, type InspectResult } from '../../services/inspect-service.js';
import { formatBytes, pluralize, titleCase } from '../../shared/utils/text.js';
import { addCommonOptions, type CommonOptions, runCommand } from '../common.js';
import type { Output } from '../output/output.js';

function renderList(items: readonly string[], maximum = 20): string {
  if (items.length === 0) {
    return 'none detected';
  }
  const visible = items.slice(0, maximum);
  const suffix = items.length > maximum ? ` (+${items.length - maximum} more)` : '';
  return `${visible.join(', ')}${suffix}`;
}

function render(result: InspectResult, output: Output): void {
  output.heading('Whaleum inspect', result.project.name);
  output.keyValue([
    ['Project id', result.project.id],
    ['Root', result.project.root],
    ['Configuration', result.project.configPath],
    ['Database', result.project.databasePath],
    ['Last scan', result.project.lastScanAt ?? 'never'],
    ['Created', result.project.createdAt],
  ]);

  output.section('Git');
  if (result.git.available && result.git.info?.isRepository) {
    output.keyValue([
      ['Branch', result.git.info.branch ?? 'detached HEAD'],
      ['Commit', result.git.info.commit ?? 'no commits'],
      [
        'Dirty files',
        result.git.info.dirtyFiles === null ? 'unknown' : String(result.git.info.dirtyFiles),
      ],
      ['Remote', result.git.info.remoteUrl ?? 'none'],
      ['Last commit', result.git.info.lastCommitSubject ?? 'none'],
    ]);
  } else {
    output.keyValue([
      ['Repository', result.git.available ? 'not a Git repository' : 'Git unavailable'],
      ['Reason', result.git.error ?? 'no repository metadata'],
    ]);
  }

  output.section('Inventory');
  output.keyValue([
    ['Files', String(result.totals.files)],
    ['Bytes', formatBytes(result.totals.bytes)],
    ['Analysis', result.analysis.inventory],
  ]);
  if (result.kinds.length > 0) {
    output.table(
      ['Kind', 'Files', 'Bytes'],
      result.kinds.map((kind) => [titleCase(kind.kind), kind.files, formatBytes(kind.bytes)]),
    );
  }

  if (result.languages.length > 0) {
    output.section('Languages');
    output.table(
      ['Language', 'Files', 'Bytes', 'Analysis'],
      result.languages.map((language) => [
        language.name,
        language.files,
        formatBytes(language.bytes),
        language.analysisLevel,
      ]),
    );
  }

  output.section('Structure');
  output.keyValue([
    ['Manifests', renderList(result.structure.manifests)],
    ['Source dirs', renderList(result.structure.sourceDirectories)],
    ['Test dirs', renderList(result.structure.testDirectories)],
    ['Docs dirs', renderList(result.structure.documentationDirectories)],
    ['Workspace packages', renderList(result.structure.workspacePackages)],
    ['Package managers', renderList(result.packageManagers.map((item) => item.name))],
    ['Build systems', renderList(result.buildSystems.map((item) => item.name))],
    ['Frameworks/tooling', renderList(result.frameworks.map((item) => item.name))],
  ]);

  if (result.structure.configFiles.length > 0) {
    output.section('Configuration files');
    output.bullets(result.structure.configFiles.slice(0, 30));
    if (result.structure.configFiles.length > 30) {
      output.muted(`  (+${result.structure.configFiles.length - 30} more)`);
    }
  }

  output.section('Analysis status');
  output.keyValue([
    ['Inventory', result.analysis.inventory],
    ['Symbols', 'not implemented'],
    ['Imports and references', 'not implemented'],
  ]);
  output.bullets(result.analysis.limitations);
  output.write();
  output.muted(`${pluralize(result.excludes.length, 'exclude pattern')} configured.`);
}

export function registerInspectCommand(program: Command): void {
  addCommonOptions(
    program.command('inspect').description('show the project structure and inventory'),
  ).action(async (options: CommonOptions) => {
    await runCommand(
      'inspect',
      options,
      () =>
        inspectProject({
          root: options.root,
          cwd: process.cwd(),
          verbose: options.verbose,
        }),
      render,
    );
  });
}
