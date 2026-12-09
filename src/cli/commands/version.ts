import type { Command } from 'commander';

import { VERSION } from '../../shared/version.js';
import { addCommonOptions, type CommonOptions, runCommand } from '../common.js';
import type { Output } from '../output/output.js';

interface VersionResult {
  version: string;
  node: string;
  platform: string;
  sqlite: string;
}

function render(result: VersionResult, output: Output): void {
  output.write(`whaleum ${result.version}`);
  output.keyValue([
    ['Node.js', result.node],
    ['Platform', result.platform],
    ['SQLite', result.sqlite],
  ]);
}

export function registerVersionCommand(program: Command): void {
  addCommonOptions(
    program.command('version').description('print Whaleum version information'),
  ).action(async (options: CommonOptions) => {
    await runCommand(
      'version',
      options,
      async () =>
        ({
          version: VERSION,
          node: process.versions.node,
          platform: `${process.platform} ${process.arch}`,
          sqlite: 'node:sqlite',
        }) satisfies VersionResult,
      render,
    );
  });
}
