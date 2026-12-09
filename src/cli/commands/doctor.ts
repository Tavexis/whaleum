import type { Command } from 'commander';

import { runDoctor, type DoctorResult } from '../../services/doctor-service.js';
import { addCommonOptions, type CommonOptions, runCommand } from '../common.js';
import type { Output } from '../output/output.js';

function render(result: DoctorResult, output: Output): void {
  output.heading('Whaleum doctor', result.root);
  for (const check of result.checks) {
    output.check(check.status, check.label, check.message);
  }
  output.section('Summary');
  output.keyValue([
    ['Passed', String(result.summary.pass)],
    ['Warnings', String(result.summary.warn)],
    ['Failed', String(result.summary.fail)],
    ['Informational', String(result.summary.info)],
  ]);
  output.write();
  if (result.healthy) {
    output.success('No blocking problems found.');
  } else {
    output.error('Doctor found blocking problems.');
  }
}

export function registerDoctorCommand(program: Command): void {
  addCommonOptions(
    program.command('doctor').description('diagnose the Whaleum environment and project metadata'),
  ).action(async (options: CommonOptions) => {
    await runCommand(
      'doctor',
      options,
      async () => {
        const result = await runDoctor({
          root: options.root,
          cwd: process.cwd(),
          verbose: options.verbose,
        });
        if (!result.healthy) {
          process.exitCode = 1;
        }
        return result;
      },
      render,
    );
  });
}
