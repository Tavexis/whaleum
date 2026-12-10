import type { Command } from 'commander';

import { inspectProject, type InspectResult } from '../../services/inspect-service.js';
import { formatBytes } from '../../shared/utils/text.js';
import { addCommonOptions, type CommonOptions, runCommand } from '../common.js';
import type { Output } from '../output/output.js';

function renderMap(result: InspectResult, output: Output): void {
  output.heading('Whaleum map', result.project.name);
  output.keyValue([
    ['Project id', result.project.id],
    ['Total files', String(result.totals.files)],
    ['Total bytes', formatBytes(result.totals.bytes)],
    ['Total symbols', String(result.genome.symbolsTotal)],
    ['Total dependencies', String(result.genome.dependenciesTotal)],
    ['Parsed files', String(result.genome.parseStatus.parsed)],
    ['Unsupported files', String(result.genome.parseStatus.unsupported)],
    ['Failed files', String(result.genome.parseStatus.failed)],
  ]);

  output.section('File kinds');
  output.table(
    ['Kind', 'Files', 'Bytes'],
    result.kinds.map((kind) => [kind.kind, String(kind.files), formatBytes(kind.bytes)]),
  );

  if (result.genome.languages.length > 0) {
    output.section('Languages (with parse status)');
    output.table(
      ['Language', 'Files', 'Parsed', 'Unsupported', 'Failed', 'Symbols', 'Dependencies'],
      result.genome.languages.map((lang) => [
        lang.name,
        lang.files,
        lang.parsed,
        lang.unsupported,
        lang.failed,
        lang.symbols,
        lang.dependencies,
      ]),
    );
  }

  output.section('Structure');
  output.keyValue([
    ['Manifests', result.structure.manifests.length > 0 ? result.structure.manifests.join(', ') : 'none'],
    ['Config files', result.structure.configFiles.length > 0 ? result.structure.configFiles.join(', ') : 'none'],
    ['Source dirs', result.structure.sourceDirectories.length > 0 ? result.structure.sourceDirectories.join(', ') : 'none'],
    ['Test dirs', result.structure.testDirectories.length > 0 ? result.structure.testDirectories.join(', ') : 'none'],
    ['Doc dirs', result.structure.documentationDirectories.length > 0 ? result.structure.documentationDirectories.join(', ') : 'none'],
    ['Workspace pkgs', result.structure.workspacePackages.length > 0 ? result.structure.workspacePackages.join(', ') : 'none'],
  ]);

  if (result.packageManagers.length > 0) {
    output.section('Package managers');
    output.bullets(result.packageManagers.map((p) => `${p.name} (${p.evidence.join(', ')})`));
  }
  if (result.buildSystems.length > 0) {
    output.section('Build systems');
    output.bullets(result.buildSystems.map((p) => `${p.name} (${p.evidence.join(', ')})`));
  }
  if (result.frameworks.length > 0) {
    output.section('Frameworks');
    output.bullets(result.frameworks.map((p) => `${p.name} (${p.evidence.join(', ')})`));
  }

  const limitations = result.analysis.limitations;
  if (limitations.length > 0) {
    output.section('Limitations');
    output.bullets(limitations);
  }
  output.write();
}

export function registerMapCommand(program: Command): void {
  addCommonOptions(
    program
      .command('map')
      .description('show project structure, language breakdown, and genome index summary'),
  ).action(async (options: CommonOptions) => {
    await runCommand(
      'map',
      options,
      () =>
        inspectProject({
          root: options.root,
          verbose: options.verbose,
        }),
      renderMap,
    );
  });
}