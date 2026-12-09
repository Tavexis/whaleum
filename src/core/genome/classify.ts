import { basename, extname } from 'node:path';

import {
  CONFIG_FILENAMES,
  DOCUMENTATION_DIRECTORY_NAMES,
  MANIFEST_FILENAMES,
  TEST_DIRECTORY_NAMES,
} from '../../shared/constants.js';
import type { FileKind } from '../../database/repositories/files.js';
import { CODE_LANGUAGE_IDS, detectLanguage } from './languages.js';

const CONFIG_BASENAME_PATTERNS = [
  /^\.env(\..+)?$/i,
  /^\.eslintrc(\..+)?$/i,
  /^\.prettierrc(\..+)?$/i,
  /^\.stylelintrc(\..+)?$/i,
  /^eslint\.config\.[cm]?[jt]s$/i,
  /^prettier\.config\.[cm]?[jt]s$/i,
  /^tsconfig(\..+)?\.json$/i,
  /^jsconfig(\..+)?\.json$/i,
  /^[a-z0-9._-]+\.config\.[cm]?[jt]s$/i,
  /^docker-compose(\..+)?\.ya?ml$/i,
  /^dockerfile(\..+)?$/i,
  /^compose\.ya?ml$/i,
  /^requirements(\..+)?\.txt$/i,
];

const TEST_FILENAME_PATTERNS = [
  /\.(test|spec)\.[^.]+$/i,
  /(^|_)test_[^/]+$/i,
  /[^/]+_test\.[^.]+$/i,
  /(^|\/)tests?\.[^.]+$/i,
  /(^|\/)spec\.[^.]+$/i,
  /Tests?\.(java|kt|cs)$/,
];

function segmentsOf(path: string): string[] {
  return path.split('/').filter(Boolean);
}

export function isTestPath(relativePath: string): boolean {
  const segments = segmentsOf(relativePath).map((segment) => segment.toLowerCase());
  if (segments.some((segment) => TEST_DIRECTORY_NAMES.has(segment))) {
    return true;
  }
  return TEST_FILENAME_PATTERNS.some((pattern) => pattern.test(relativePath));
}

export function isDocumentationPath(relativePath: string): boolean {
  const lower = relativePath.toLowerCase();
  const name = basename(lower);
  const extension = extname(lower);
  if (['.md', '.mdx', '.markdown', '.rst'].includes(extension)) {
    return true;
  }
  if (
    ['readme', 'changelog', 'contributing', 'license', 'authors', 'notice'].some((prefix) =>
      name.startsWith(prefix),
    )
  ) {
    return true;
  }
  return segmentsOf(lower).some((segment) => DOCUMENTATION_DIRECTORY_NAMES.has(segment));
}

export function isConfigPath(relativePath: string): boolean {
  const name = basename(relativePath);
  if (CONFIG_FILENAMES.has(name)) {
    return true;
  }
  if (CONFIG_BASENAME_PATTERNS.some((pattern) => pattern.test(name))) {
    return true;
  }
  const segments = segmentsOf(relativePath.toLowerCase());
  return segments.includes('.github') || segments.includes('.devcontainer');
}

export function classifyPath(relativePath: string, isBinary: boolean): FileKind {
  const name = basename(relativePath);
  if (isBinary) {
    return 'binary';
  }
  if (MANIFEST_FILENAMES.has(name)) {
    return 'manifest';
  }
  if (isTestPath(relativePath)) {
    return 'test';
  }
  if (isDocumentationPath(relativePath)) {
    return 'docs';
  }
  if (isConfigPath(relativePath)) {
    return 'config';
  }
  const language = detectLanguage(relativePath);
  if (language && CODE_LANGUAGE_IDS.has(language.id)) {
    return 'source';
  }
  return 'other';
}
