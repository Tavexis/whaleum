import { describe, expect, it } from 'vitest';

import {
  classifyPath,
  isConfigPath,
  isDocumentationPath,
  isTestPath,
} from '../../../src/core/genome/classify.js';
import { detectLanguage, supportedExtensions } from '../../../src/core/genome/languages.js';

describe('language detection', () => {
  it('maps extensions to declared adapters', () => {
    expect(detectLanguage('src/app.ts')?.name).toBe('TypeScript');
    expect(detectLanguage('src/app.tsx')?.name).toBe('TypeScript (TSX)');
    expect(detectLanguage('src/app.py')?.name).toBe('Python');
    expect(detectLanguage('src/lib.rs')?.name).toBe('Rust');
    expect(detectLanguage('src/main.go')?.name).toBe('Go');
    expect(detectLanguage('unknown.xyz')).toBeNull();
    expect(supportedExtensions()).toContain('.rs');
  });

  it('records syntax-level analysis capabilities', () => {
    const adapter = detectLanguage('src/app.ts');
    expect(adapter?.parserAvailable).toBe(true);
    expect(adapter?.analysisLevel).toBe('syntax');
    expect(adapter?.capabilities.symbols).toBe(true);
    expect(adapter?.capabilities.imports).toBe(true);
    expect(adapter?.capabilities.exports).toBe(true);
    expect(adapter?.capabilities.references).toBe(false);
  });

  it('records inventory-only analysis limits for unsupported languages', () => {
    const adapter = detectLanguage('README.md');
    expect(adapter?.parserAvailable).toBe(false);
    expect(adapter?.analysisLevel).toBe('inventory-only');
    expect(adapter?.capabilities.symbols).toBe(false);
  });
});

describe('path classification', () => {
  it('classifies manifests, sources, tests, docs, config, and binaries', () => {
    expect(classifyPath('package.json', false)).toBe('manifest');
    expect(classifyPath('src/auth.ts', false)).toBe('source');
    expect(classifyPath('tests/auth.test.ts', false)).toBe('test');
    expect(classifyPath('src/auth.spec.ts', false)).toBe('test');
    expect(classifyPath('README.md', false)).toBe('docs');
    expect(classifyPath('docs/architecture.md', false)).toBe('docs');
    expect(classifyPath('tsconfig.json', false)).toBe('config');
    expect(classifyPath('.github/workflows/ci.yml', false)).toBe('config');
    expect(classifyPath('Dockerfile', false)).toBe('config');
    expect(classifyPath('vite.config.ts', false)).toBe('config');
    expect(classifyPath('assets/logo.png', true)).toBe('binary');
    expect(classifyPath('src/data.json', false)).toBe('other');
    expect(classifyPath('scripts/build.sh', false)).toBe('source');
  });

  it('exposes focused predicates', () => {
    expect(isTestPath('tests/unit/foo.ts')).toBe(true);
    expect(isTestPath('src/foo_test.py')).toBe(true);
    expect(isTestPath('src/foo.ts')).toBe(false);
    expect(isDocumentationPath('CHANGELOG.md')).toBe(true);
    expect(isDocumentationPath('src/foo.ts')).toBe(false);
    expect(isConfigPath('.whaleumignore')).toBe(false);
    expect(isConfigPath('pnpm-workspace.yaml')).toBe(false);
  });
});
