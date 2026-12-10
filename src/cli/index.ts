import { Command, CommanderError } from 'commander';

import { VERSION } from '../shared/version.js';
import { registerConfigCommand } from './commands/config.js';
import { registerDependenciesCommand } from './commands/dependencies.js';
import { registerDoctorCommand } from './commands/doctor.js';
import { registerIndexCommand } from './commands/index.js';
import { registerInitCommand } from './commands/init.js';
import { registerInspectCommand } from './commands/inspect.js';
import { registerMapCommand } from './commands/map.js';
import { registerReindexCommand } from './commands/reindex.js';
import { registerStatusCommand } from './commands/status.js';
import { registerSymbolsCommand } from './commands/symbols.js';
import { registerVersionCommand } from './commands/version.js';

export function createProgram(): Command {
  const program = new Command();
  program
    .name('whaleum')
    .description('Local-first, deterministic project intelligence for software engineers.')
    .version(VERSION, '-V, --version', 'print the Whaleum version')
    .showHelpAfterError()
    .exitOverride();

  registerInitCommand(program);
  registerInspectCommand(program);
  registerStatusCommand(program);
  registerDoctorCommand(program);
  registerConfigCommand(program);
  registerVersionCommand(program);
  registerMapCommand(program);
  registerSymbolsCommand(program);
  registerDependenciesCommand(program);
  registerIndexCommand(program);
  registerReindexCommand(program);

  return program;
}

export async function main(argv: readonly string[] = process.argv): Promise<void> {
  for (const stream of [process.stdout, process.stderr]) {
    stream.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EPIPE') {
        process.exit(0);
      }
      process.exit(1);
    });
  }

  const program = createProgram();
  if (argv.length <= 2) {
    program.outputHelp();
    return;
  }
  try {
    await program.parseAsync([...argv]);
  } catch (error) {
    if (error instanceof CommanderError) {
      if (error.code === 'commander.helpDisplayed' || error.code === 'commander.version') {
        process.exitCode = 0;
        return;
      }
      process.exitCode = 2;
      return;
    }
    process.stderr.write(`Unexpected failure: ${(error as Error).message}\n`);
    process.exitCode = 9;
  }
}

void main();
