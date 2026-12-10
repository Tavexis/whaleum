import type { Command } from 'commander';

import { initializeProject, type InitializeProjectResult } from '../../services/init-service.js';
import { formatBytes, formatDuration, pluralize } from '../../shared/utils/text.js';
import { addCommonOptions, type CommonOptions, runCommand } from '../common.js';
import type { Output } from '../output/output.js';

function render(result: InitializeProjectResult, output: Output): void {
  output.heading('Whaleum initialized', result.config.name);
  output.keyValue([
    ['Project', result.config.name],
    ['Project id', result.config.projectId],
    ['Root', result.root],
    ['Configuration', result.configPath],
    ['Database', result.databasePath],
    ['Data directory', result.dataDir],
    [
      'Git',
      result.git.info?.isRepository
        ? `${result.git.info.branch ?? 'detached'} @ ${result.git.info.commit?.slice(0, 12) ?? 'no commits'}`
        : 'not a Git repository',
    ],
  ]);

  output.section('Initial inventory');
  output.keyValue([
    ['Files seen', String(result.scan.filesSeen)],
    ['Files indexed', `${result.scan.filesIndexed} (${formatBytes(result.scan.bytesIndexed)})`],
    ['Added', String(result.scan.filesAdded)],
    ['Changed', String(result.scan.filesChanged)],
    ['Removed', String(result.scan.filesRemoved)],
    ['Directories', String(result.scan.directoriesScanned)],
    ['Duration', formatDuration(result.scan.durationMs)],
  ]);

  if (result.scan.languages.length > 0) {
    output.section('Languages');
    output.table(
      ['Language', 'Files', 'Bytes', 'Analysis'],
      result.scan.languages.map((language) => [
        language.name,
        language.files,
        formatBytes(language.bytes),
        language.analysisLevel,
      ]),
    );
  }

  if (result.genome !== null) {
    output.section('Genome index');
    output.keyValue([
      ['Mode', result.genome.mode],
      ['Files parsed', String(result.genome.filesParsed)],
      ['Symbols indexed', String(result.genome.symbolsIndexed)],
      ['Dependencies indexed', String(result.genome.dependenciesIndexed)],
      ['Duration', formatDuration(result.genome.durationMs)],
    ]);
  }

  const allWarnings = [...result.scan.warnings];
  if (result.genomeWarning !== null) {
    allWarnings.push(result.genomeWarning);
  }
  if (result.genome?.warnings.length) {
    allWarnings.push(...result.genome.warnings);
  }
  if (allWarnings.length > 0) {
    output.section('Limitations');
    output.bullets(allWarnings);
  }

  if (result.scan.errors > 0) {
    output.warning(`${pluralize(result.scan.errors, 'file')} could not be read.`);
  }
  output.write();
  output.success(`Run 'whaleum inspect' to review the project.`);
  
  output.section('Available commands');
  output.bullets([
    'inspect  - show project structure, inventory, and genome summary',
    'status   - show index state, database health, and recent events',
    'doctor   - diagnose environment, configuration, and database',
    'map      - project structure, language breakdown, genome index',
    'symbols  - symbol index summary and language breakdown',
    'dependencies - dependency graph summary and language breakdown',
    'index    - incrementally update genome index (changed files)',
    'reindex  - fully rebuild genome index from scratch',
    'config   - show|validate|edit|reset configuration',
    'version  - print version and runtime info',
  ]);
}

export function registerInitCommand(program: Command): void {
  addCommonOptions(
    program
      .command('init')
      .description('initialize Whaleum in a project directory')
      .option('--name <name>', 'project display name'),
  ).action(async (options: CommonOptions & { name?: string }) => {
    await runCommand(
      'init',
      options,
      () =>
        initializeProject({
          root: options.root ?? process.cwd(),
          name: options.name,
          verbose: options.verbose,
        }),
      render,
    );
  });
}
