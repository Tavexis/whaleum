import type { Command } from 'commander';

import { projectStatus, type StatusResult } from '../../services/status-service.js';
import { formatBytes, formatDuration, titleCase } from '../../shared/utils/text.js';
import { addCommonOptions, type CommonOptions, runCommand } from '../common.js';
import type { Output } from '../output/output.js';

function render(result: StatusResult, output: Output): void {
  output.heading('Whaleum status', result.project.name);
  output.keyValue([
    ['Root', result.project.root],
    ['Last scan', result.project.lastScanAt ?? 'never'],
    ['Database', result.database.path],
    [
      'Database size',
      result.database.sizeBytes === null ? 'unknown' : formatBytes(result.database.sizeBytes),
    ],
    ['Schema version', String(result.database.schemaVersion)],
    ['Integrity', result.database.integrity.join(', ') || 'unknown'],
  ]);

  output.section('Inventory');
  output.keyValue([
    ['Files', String(result.inventory.files)],
    ['Bytes', formatBytes(result.inventory.bytes)],
  ]);
  if (result.inventory.kinds.length > 0) {
    output.table(
      ['Kind', 'Files', 'Bytes'],
      result.inventory.kinds.map((kind) => [
        titleCase(kind.kind),
        kind.files,
        formatBytes(kind.bytes),
      ]),
    );
  }
  if (result.inventory.languages.length > 0) {
    output.table(
      ['Language', 'Files', 'Bytes'],
      result.inventory.languages.map((language) => [
        language.name,
        language.files,
        formatBytes(language.bytes),
      ]),
    );
  }

  output.section('Indexing');
  if (result.indexing.latestJob) {
    const job = result.indexing.latestJob;
    output.keyValue([
      ['Latest job', job.status],
      ['Mode', job.mode],
      ['Started', job.startedAt],
      ['Finished', job.finishedAt ?? 'still running'],
      ['Files seen', String(job.filesSeen)],
      ['Files indexed', String(job.filesIndexed)],
      ['Errors', String(job.errors)],
    ]);
  } else {
    output.keyValue([['Latest job', 'none recorded']]);
  }
  output.keyValue([['Symbol index', 'not implemented (inventory only)']]);

  output.section('Health');
  output.keyValue([
    ['Latest build', 'not recorded'],
    ['Latest test', 'not recorded'],
    ['Active anomalies', 'not implemented'],
    ['Automation', `${result.automation.mode} (inactive)`],
  ]);
  output.bullets([result.health.message, result.automation.note].filter(Boolean));

  if (result.git.available && result.git.info?.isRepository) {
    output.section('Git');
    output.keyValue([
      ['Branch', result.git.info.branch ?? 'detached HEAD'],
      ['Commit', result.git.info.commit?.slice(0, 12) ?? 'no commits'],
      [
        'Dirty files',
        result.git.info.dirtyFiles === null ? 'unknown' : String(result.git.info.dirtyFiles),
      ],
    ]);
  }

  if (result.recentEvents.length > 0) {
    output.section('Recent events');
    output.table(
      ['Time', 'Type', 'Result', 'Duration'],
      result.recentEvents.map((event) => [
        event.timestamp,
        event.type,
        event.result ?? '-',
        event.durationMs === null ? '-' : formatDuration(event.durationMs),
      ]),
    );
  }

  if (result.warnings.length > 0) {
    output.section('Warnings');
    output.bullets(result.warnings);
  }
}

export function registerStatusCommand(program: Command): void {
  addCommonOptions(
    program.command('status').description('show project index and health status'),
  ).action(async (options: CommonOptions) => {
    await runCommand(
      'status',
      options,
      () =>
        projectStatus({
          root: options.root,
          cwd: process.cwd(),
          verbose: options.verbose,
        }),
      render,
    );
  });
}
