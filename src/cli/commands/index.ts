import type { Command } from 'commander';

import { indexGenomeService, type IndexServiceResult } from '../../services/index-service.js';
import { formatDuration } from '../../shared/utils/text.js';
import { addCommonOptions, type CommonOptions, runCommand } from '../common.js';
import type { Output } from '../output/output.js';

function renderIndex(result: IndexServiceResult, output: Output): void {
  output.heading('Whaleum index', result.projectName);
  output.keyValue([
    ['Project id', result.projectId],
    ['Root', result.root],
    ['Mode', 'incremental'],
  ]);

  if (result.genome !== null) {
    output.section('Results');
    output.keyValue([
      ['Files considered', String(result.genome.filesConsidered)],
      ['Files parsed', String(result.genome.filesParsed)],
      ['Files unchanged', String(result.genome.filesUnchanged)],
      ['Files unsupported', String(result.genome.filesUnsupported)],
      ['Files failed', String(result.genome.filesFailed)],
      ['Files removed', String(result.genome.filesRemoved)],
      ['Symbols indexed', String(result.genome.symbolsIndexed)],
      ['Dependencies indexed', String(result.genome.dependenciesIndexed)],
      ['Duration', formatDuration(result.genome.durationMs)],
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
  }

  if (result.genomeWarning !== null) {
    output.section('Warning');
    output.warning(result.genomeWarning);
  }

  if (result.genome?.warnings.length) {
    output.section('Limitations');
    output.bullets(result.genome.warnings);
  }

  if (result.genome?.failures.length) {
    output.section('Failures');
    output.bullets(
      result.genome.failures.map((f) => `${f.path}: ${f.message}`),
    );
  }

  output.write();
  output.success(`Incremental index completed.`);
}

export function registerIndexCommand(program: Command): void {
  addCommonOptions(
    program
      .command('index')
      .description('incrementally update the genome index (parse changed files)'),
  ).action(async (options: CommonOptions) => {
    await runCommand(
      'index',
      options,
      () =>
        indexGenomeService({
          root: options.root,
          verbose: options.verbose,
          mode: 'incremental',
        }),
      renderIndex,
    );
  });
}