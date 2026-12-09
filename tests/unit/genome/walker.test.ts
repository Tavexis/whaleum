import { symlink } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { walkProject } from '../../../src/core/genome/walker.js';
import { createTempDirectory, removeDirectory, writeFixture } from '../../helpers/cli.js';

const temporaryDirectories: string[] = [];

afterEach(async () => {
  while (temporaryDirectories.length > 0) {
    const directory = temporaryDirectories.pop();
    if (directory) {
      await removeDirectory(directory);
    }
  }
});

async function fixture(): Promise<string> {
  const root = await createTempDirectory('whaleum-walk-');
  temporaryDirectories.push(root);
  await writeFixture(root, {
    'src/a.ts': 'export const a = 1;\n',
    'src/b.py': 'value = 1\n',
    'ignored.txt': 'ignore me\n',
    'ignored-dir/nested.ts': 'export const nested = 1;\n',
    'node_modules/pkg/index.js': 'module.exports = 1;\n',
    '.whaleum/config.json': '{}\n',
    'large.bin': Buffer.alloc(300, 1),
    '.gitignore': 'ignored.txt\nignored-dir/\n',
  });
  await symlink(join(root, 'src/a.ts'), join(root, 'linked.ts'));
  return root;
}

describe('project walker', () => {
  it('respects ignore rules, limits, forced metadata exclusions, and symlinks', async () => {
    const root = await fixture();
    const result = await walkProject({
      root,
      excludes: ['node_modules'],
      maxFileSizeBytes: 100,
      followSymlinks: false,
    });
    const paths = result.files.map((file) => file.relativePath);

    expect(paths).toContain('src/a.ts');
    expect(paths).toContain('src/b.py');
    expect(paths).not.toContain('ignored.txt');
    expect(paths).not.toContain('ignored-dir/nested.ts');
    expect(paths).not.toContain('node_modules/pkg/index.js');
    expect(paths).not.toContain('.whaleum/config.json');
    expect(paths).not.toContain('large.bin');
    expect(paths).not.toContain('linked.ts');
    expect(result.skipped.map((entry) => entry.reason)).toContain('symlink');
    expect(result.skipped.map((entry) => entry.reason)).toContain('too-large');
  });

  it('follows safe symlinks when explicitly enabled', async () => {
    const root = await fixture();
    const result = await walkProject({
      root,
      excludes: ['node_modules'],
      maxFileSizeBytes: 100,
      followSymlinks: true,
    });
    expect(result.files.map((file) => file.relativePath)).toContain('linked.ts');
  });
});
