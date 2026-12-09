import type { Command } from 'commander';

import {
  editProjectConfiguration,
  getConfigView,
  resetProjectConfiguration,
  validateProjectConfiguration,
  type ConfigEditResult,
  type ConfigResetResult,
  type ConfigValidationResult,
  type ConfigView,
} from '../../services/config-service.js';
import { UsageError } from '../../shared/errors.js';
import { addCommonOptions, type CommonOptions, runCommand } from '../common.js';
import type { Output } from '../output/output.js';

function renderShow(result: ConfigView, output: Output): void {
  output.heading('Whaleum configuration', result.config.name);
  output.keyValue([
    ['Project id', result.config.projectId],
    ['Root', result.root],
    ['Project config', result.configPath],
    ['User config', result.userConfigPath],
    ['Data directory', result.dataDir],
    ['Database', result.databasePath],
    ['Schema version', String(result.config.schemaVersion)],
  ]);

  output.section('Indexing');
  output.keyValue([
    ['Max file size', `${result.config.indexing.maxFileSizeBytes} bytes`],
    ['Concurrency', String(result.config.indexing.concurrency)],
    ['Follow symlinks', result.config.indexing.followSymlinks ? 'yes' : 'no'],
  ]);

  output.section('Automation');
  output.keyValue([
    ['Mode', result.config.automation.mode],
    ['Approved commands', String(result.config.automation.approvedCommands.length)],
  ]);

  output.section('Statistics');
  output.keyValue([
    ['Window size', String(result.config.statistics.windowSize)],
    ['Minimum samples', String(result.config.statistics.minimumSamples)],
    ['Baseline safeguard sigma', String(result.config.statistics.baselineSafeguardSigma)],
  ]);

  output.section('Monitoring and output');
  output.keyValue([
    ['Debounce', `${result.config.monitoring.debounceMs} ms`],
    ['Maximum batch', String(result.config.monitoring.maxBatchSize)],
    ['Log level', result.config.logging.level],
    ['Color mode', result.config.output.color],
  ]);

  output.section('Excludes');
  const excludes = result.config.excludes;
  output.bullets(excludes.slice(0, 20));
  if (excludes.length > 20) {
    output.muted(`  (+${excludes.length - 20} more)`);
  }
}

function renderValidate(result: ConfigValidationResult, output: Output): void {
  output.heading('Whaleum configuration validation');
  output.keyValue([
    ['Project', result.config.name],
    ['Configuration', result.configPath],
    ['Valid', result.valid ? 'yes' : 'no'],
  ]);
  output.success('Configuration is valid.');
}

function renderEdit(result: ConfigEditResult, output: Output): void {
  output.heading('Whaleum configuration updated');
  output.keyValue([
    ['Configuration', result.configPath],
    ['Backup', result.backupPath],
  ]);
  output.success('Configuration is valid after editing.');
}

function renderReset(result: ConfigResetResult, output: Output): void {
  output.heading('Whaleum configuration reset');
  output.keyValue([
    ['Configuration', result.configPath],
    ['Backup', result.backupPath],
  ]);
  output.success('Configuration was reset to defaults. The project id and name were preserved.');
}

export function registerConfigCommand(program: Command): void {
  const config = program
    .command('config')
    .description('inspect, validate, edit, or reset configuration');
  config.action(() => {
    config.outputHelp();
  });

  addCommonOptions(config.command('show').description('show the effective configuration')).action(
    async (options: CommonOptions) => {
      await runCommand(
        'config show',
        options,
        () =>
          getConfigView({
            root: options.root,
            cwd: process.cwd(),
            verbose: options.verbose,
          }),
        renderShow,
      );
    },
  );

  addCommonOptions(
    config.command('validate').description('validate the project configuration'),
  ).action(async (options: CommonOptions) => {
    await runCommand(
      'config validate',
      options,
      () =>
        validateProjectConfiguration({
          root: options.root,
          cwd: process.cwd(),
          verbose: options.verbose,
        }),
      renderValidate,
    );
  });

  addCommonOptions(
    config.command('edit').description('open the project configuration in $VISUAL or $EDITOR'),
  ).action(async (options: CommonOptions) => {
    await runCommand(
      'config edit',
      options,
      () =>
        editProjectConfiguration({
          root: options.root,
          cwd: process.cwd(),
          verbose: options.verbose,
          json: options.json,
        }),
      renderEdit,
    );
  });

  addCommonOptions(
    config
      .command('reset')
      .description('reset project configuration to defaults')
      .option('--yes', 'confirm the reset'),
  ).action(async (options: CommonOptions & { yes?: boolean }) => {
    await runCommand(
      'config reset',
      options,
      async () => {
        if (options.yes !== true) {
          throw new UsageError('`config reset` requires --yes to confirm.', {
            hint: 'A backup of the current configuration is created before resetting.',
          });
        }
        return resetProjectConfiguration({
          root: options.root,
          cwd: process.cwd(),
          verbose: options.verbose,
        });
      },
      renderReset,
    );
  });
}
