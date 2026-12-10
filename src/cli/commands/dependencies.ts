import type { Command } from 'commander';

import { inspectProject, type InspectResult } from '../../services/inspect-service.js';
import { addCommonOptions, type CommonOptions, runCommand } from '../common.js';
import type { Output } from '../output/output.js';

function renderDependencies(result: InspectResult, output: Output): void {
  output.heading('Whaleum dependencies', result.project.name);
  output.keyValue([
    ['Project id', result.project.id],
    ['Total dependencies', String(result.genome.dependenciesTotal)],
    ['Total symbols', String(result.genome.symbolsTotal)],
    ['Parsed files', String(result.genome.parseStatus.parsed)],
    ['Unsupported files', String(result.genome.parseStatus.unsupported)],
    ['Failed files', String(result.genome.parseStatus.failed)],
  ]);

  if (result.genome.languages.length > 0) {
    output.section('By language');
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

  const limitations = result.analysis.limitations;
  if (limitations.length > 0) {
    output.section('Limitations');
    output.bullets(limitations);
  }
  output.write();
}

export function registerDependenciesCommand(program: Command): void {
  addCommonOptions(
    program
      .command('dependencies')
      .description('show project dependency graph summary and language breakdown'),
  ).action(async (options: CommonOptions) => {
    await runCommand(
      'dependencies',
      options,
      () =>
        inspectProject({
          root: options.root,
          verbose: options.verbose,
        }),
      renderDependencies,
    );
  });
}