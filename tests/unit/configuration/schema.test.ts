import { describe, expect, it } from 'vitest';

import { ConfigError } from '../../../src/shared/errors.js';
import {
  createDefaultProjectConfig,
  validateConfigSemantics,
} from '../../../src/core/configuration/schema.js';
import { parseProjectConfig, parseUserConfig } from '../../../src/core/configuration/load.js';
import { projectIdForRoot } from '../../../src/shared/utils/fs.js';

const PROJECT_ID = '0123456789abcdef';

function config() {
  return createDefaultProjectConfig({ projectId: PROJECT_ID, name: 'example' });
}

describe('project configuration schema', () => {
  it('creates a complete default configuration', () => {
    const result = config();
    expect(result.schemaVersion).toBe(1);
    expect(result.projectId).toBe(PROJECT_ID);
    expect(result.name).toBe('example');
    expect(result.indexing.concurrency).toBe(8);
    expect(result.automation.mode).toBe('monitor');
    expect(result.statistics.windowSize).toBe(30);
    expect(result.excludes).toContain('node_modules');
  });

  it('rejects unknown fields', () => {
    expect(() => parseProjectConfig({ ...config(), unexpected: true }, 'test-config')).toThrow(
      ConfigError,
    );
  });

  it('rejects semantically inconsistent statistics', () => {
    const invalid = config();
    invalid.statistics.minimumSamples = 100;
    invalid.statistics.windowSize = 30;
    expect(validateConfigSemantics(invalid)).toContainEqual({
      path: 'statistics.minimumSamples',
      message: 'minimumSamples must not exceed windowSize',
    });
    expect(() => parseProjectConfig(invalid, 'test-config')).toThrow(ConfigError);
  });

  it('accepts valid user configuration and rejects unknown user fields', () => {
    expect(parseUserConfig({ dataDir: '/tmp/whaleum-data' }, 'user-config')).toEqual({
      dataDir: '/tmp/whaleum-data',
    });
    expect(() => parseUserConfig({ other: true }, 'user-config')).toThrow(ConfigError);
  });

  it('derives a stable 16-character project id from a root path', () => {
    const first = projectIdForRoot('/tmp/project');
    const second = projectIdForRoot('/tmp/project');
    expect(first).toBe(second);
    expect(first).toMatch(/^[0-9a-f]{16}$/);
    expect(projectIdForRoot('/tmp/other')).not.toBe(first);
  });
});
