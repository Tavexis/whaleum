import { basename } from 'node:path';

import {
  CONFIG_FILENAMES,
  DOCUMENTATION_DIRECTORY_NAMES,
  MANIFEST_FILENAMES,
  SOURCE_DIRECTORY_NAMES,
  TEST_DIRECTORY_NAMES,
} from '../../shared/constants.js';
import { readJsonFile } from '../../shared/utils/fs.js';
import type { WalkedFile } from './walker.js';
import { readSmallTextFile } from './walker.js';
import { isConfigPath } from './classify.js';
import { LANGUAGE_ADAPTERS, detectLanguage, type LanguageAnalysisLevel } from './languages.js';

export interface EvidenceItem {
  name: string;
  evidence: string[];
}

export interface LanguageSummary {
  id: string;
  name: string;
  files: number;
  bytes: number;
  analysisLevel: LanguageAnalysisLevel;
  parserAvailable: boolean;
  limitations: readonly string[];
}

export interface ProjectDiscovery {
  root: string;
  name: string;
  languages: LanguageSummary[];
  manifests: string[];
  configFiles: string[];
  sourceDirectories: string[];
  testDirectories: string[];
  documentationDirectories: string[];
  workspacePackages: string[];
  packageManagers: EvidenceItem[];
  buildSystems: EvidenceItem[];
  frameworks: EvidenceItem[];
  warnings: string[];
}

interface PackageJson {
  name?: unknown;
  packageManager?: unknown;
  dependencies?: unknown;
  devDependencies?: unknown;
  peerDependencies?: unknown;
  optionalDependencies?: unknown;
  workspaces?: unknown;
  scripts?: unknown;
}

const JS_FRAMEWORKS: Readonly<Record<string, string>> = {
  next: 'Next.js',
  react: 'React',
  'react-dom': 'React',
  vue: 'Vue',
  nuxt: 'Nuxt',
  svelte: 'Svelte',
  '@sveltejs/kit': 'SvelteKit',
  '@angular/core': 'Angular',
  astro: 'Astro',
  express: 'Express',
  fastify: 'Fastify',
  koa: 'Koa',
  '@nestjs/core': 'NestJS',
  electron: 'Electron',
  'react-native': 'React Native',
  expo: 'Expo',
  vite: 'Vite',
  webpack: 'Webpack',
  rollup: 'Rollup',
  esbuild: 'esbuild',
  tsup: 'tsup',
  jest: 'Jest',
  vitest: 'Vitest',
  mocha: 'Mocha',
  '@playwright/test': 'Playwright',
  cypress: 'Cypress',
  tailwindcss: 'Tailwind CSS',
  prisma: 'Prisma',
  'drizzle-orm': 'Drizzle ORM',
  typeorm: 'TypeORM',
  sequelize: 'Sequelize',
  mongoose: 'Mongoose',
  '@trpc/server': 'tRPC',
  graphql: 'GraphQL',
  'react-router': 'React Router',
  '@tanstack/react-query': 'TanStack Query',
};

const PYTHON_FRAMEWORKS: Readonly<Record<string, string>> = {
  django: 'Django',
  flask: 'Flask',
  fastapi: 'FastAPI',
  pytest: 'pytest',
  sqlalchemy: 'SQLAlchemy',
  pydantic: 'Pydantic',
  numpy: 'NumPy',
  pandas: 'pandas',
  torch: 'PyTorch',
  tensorflow: 'TensorFlow',
};

const RUST_FRAMEWORKS: Readonly<Record<string, string>> = {
  axum: 'Axum',
  'actix-web': 'Actix Web',
  rocket: 'Rocket',
  tonic: 'Tonic',
  clap: 'Clap',
  serde: 'Serde',
  tokio: 'Tokio',
  diesel: 'Diesel',
  sqlx: 'SQLx',
};

const GO_FRAMEWORKS: Readonly<Record<string, string>> = {
  'github.com/gin-gonic/gin': 'Gin',
  'github.com/labstack/echo': 'Echo',
  'github.com/gofiber/fiber': 'Fiber',
  'google.golang.org/grpc': 'gRPC',
  'gorm.io/gorm': 'GORM',
};

const JAVA_FRAMEWORKS: Readonly<Record<string, string>> = {
  'spring-boot': 'Spring Boot',
  quarkus: 'Quarkus',
  micronaut: 'Micronaut',
  junit: 'JUnit',
  hibernate: 'Hibernate',
};

const CONFIG_FRAMEWORK_HINTS: Readonly<Record<string, string>> = {
  'next.config.js': 'Next.js',
  'next.config.mjs': 'Next.js',
  'next.config.ts': 'Next.js',
  'nuxt.config.ts': 'Nuxt',
  'svelte.config.js': 'Svelte',
  'astro.config.mjs': 'Astro',
  'vite.config.js': 'Vite',
  'vite.config.mjs': 'Vite',
  'vite.config.ts': 'Vite',
  'webpack.config.js': 'Webpack',
  'webpack.config.ts': 'Webpack',
  'rollup.config.js': 'Rollup',
  'rollup.config.mjs': 'Rollup',
  'rollup.config.ts': 'Rollup',
  'vitest.config.ts': 'Vitest',
  'jest.config.js': 'Jest',
  'jest.config.ts': 'Jest',
  'playwright.config.ts': 'Playwright',
  'cypress.config.ts': 'Cypress',
  'tailwind.config.js': 'Tailwind CSS',
  'tailwind.config.ts': 'Tailwind CSS',
};

function addEvidence(map: Map<string, Set<string>>, name: string, evidence: string): void {
  const current = map.get(name) ?? new Set<string>();
  current.add(evidence);
  map.set(name, current);
}

function toEvidenceItems(map: Map<string, Set<string>>): EvidenceItem[] {
  return [...map.entries()]
    .map(([name, evidence]) => ({ name, evidence: [...evidence].sort() }))
    .sort((left, right) => left.name.localeCompare(right.name));
}

function dependencyNames(packageJson: PackageJson): Array<{ name: string; version: string }> {
  const result: Array<{ name: string; version: string }> = [];
  for (const field of [
    'dependencies',
    'devDependencies',
    'peerDependencies',
    'optionalDependencies',
  ] as const) {
    const value = packageJson[field];
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      continue;
    }
    for (const [name, version] of Object.entries(value)) {
      result.push({ name, version: typeof version === 'string' ? version : 'unknown' });
    }
  }
  return result;
}

function directorySet(files: readonly WalkedFile[], names: ReadonlySet<string>): string[] {
  const directories = new Set<string>();
  for (const file of files) {
    const segments = file.relativePath.split('/');
    const first = segments[0];
    if (first && names.has(first)) {
      directories.add(first);
    }
    if ((first === 'apps' || first === 'packages') && segments.length >= 3) {
      const second = segments[1];
      const third = segments[2];
      if (second) {
        if (names.has(third ?? '')) {
          directories.add(`${first}/${second}/${third}`);
        } else if (segments.length === 3 && MANIFEST_FILENAMES.has(third ?? '')) {
          directories.add(`${first}/${second}`);
        }
      }
    }
  }
  return [...directories].sort();
}

function workspacePackageSet(files: readonly WalkedFile[]): string[] {
  const packages = new Set<string>();
  for (const file of files) {
    const segments = file.relativePath.split('/');
    if (segments.length === 3 && (segments[0] === 'apps' || segments[0] === 'packages')) {
      if (MANIFEST_FILENAMES.has(segments[2] ?? '')) {
        packages.add(`${segments[0]}/${segments[1]}`);
      }
    }
  }
  return [...packages].sort();
}

async function readPackageJson(
  root: string,
  manifests: readonly string[],
): Promise<{ packageJson: PackageJson | null; warnings: string[] }> {
  if (!manifests.includes('package.json')) {
    return { packageJson: null, warnings: [] };
  }
  try {
    const value = await readJsonFile(`${root}/package.json`);
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return { packageJson: null, warnings: ['package.json does not contain a JSON object.'] };
    }
    return { packageJson: value as PackageJson, warnings: [] };
  } catch (error) {
    return {
      packageJson: null,
      warnings: [`Could not parse package.json: ${(error as Error).message}`],
    };
  }
}

function addDependencyFrameworks(
  packageJson: PackageJson,
  frameworks: Map<string, Set<string>>,
): void {
  for (const dependency of dependencyNames(packageJson)) {
    const framework = JS_FRAMEWORKS[dependency.name];
    if (framework) {
      addEvidence(
        frameworks,
        framework,
        `package.json dependency ${dependency.name}@${dependency.version}`,
      );
    }
  }
}

function detectConfigFrameworks(
  files: readonly WalkedFile[],
  frameworks: Map<string, Set<string>>,
): void {
  for (const file of files) {
    const name = basename(file.relativePath);
    const framework = CONFIG_FRAMEWORK_HINTS[name];
    if (framework) {
      addEvidence(frameworks, framework, file.relativePath);
    }
  }
}

async function detectPythonFrameworks(
  root: string,
  files: readonly WalkedFile[],
  frameworks: Map<string, Set<string>>,
): Promise<void> {
  for (const file of files) {
    const name = basename(file.relativePath).toLowerCase();
    if (!name.startsWith('requirements') && name !== 'pyproject.toml') {
      continue;
    }
    const text = await readSmallTextFile(`${root}/${file.relativePath}`);
    if (text === null) {
      continue;
    }
    const lower = text.toLowerCase();
    for (const [token, framework] of Object.entries(PYTHON_FRAMEWORKS)) {
      if (new RegExp(`(^|[^a-z0-9_-])${token}([^a-z0-9_-]|$)`, 'm').test(lower)) {
        addEvidence(frameworks, framework, file.relativePath);
      }
    }
  }
}

async function detectCargoFrameworks(
  root: string,
  files: readonly WalkedFile[],
  frameworks: Map<string, Set<string>>,
): Promise<void> {
  for (const file of files) {
    if (basename(file.relativePath) !== 'Cargo.toml') {
      continue;
    }
    const text = await readSmallTextFile(`${root}/${file.relativePath}`);
    if (text === null) {
      continue;
    }
    for (const [token, framework] of Object.entries(RUST_FRAMEWORKS)) {
      if (new RegExp(`^\\s*${token}\\s*=`, 'm').test(text)) {
        addEvidence(frameworks, framework, file.relativePath);
      }
    }
  }
}

async function detectGoFrameworks(
  root: string,
  files: readonly WalkedFile[],
  frameworks: Map<string, Set<string>>,
): Promise<void> {
  for (const file of files) {
    if (basename(file.relativePath) !== 'go.mod') {
      continue;
    }
    const text = await readSmallTextFile(`${root}/${file.relativePath}`);
    if (text === null) {
      continue;
    }
    for (const [token, framework] of Object.entries(GO_FRAMEWORKS)) {
      if (text.includes(token)) {
        addEvidence(frameworks, framework, file.relativePath);
      }
    }
  }
}

async function detectJavaFrameworks(
  root: string,
  files: readonly WalkedFile[],
  frameworks: Map<string, Set<string>>,
): Promise<void> {
  for (const file of files) {
    const name = basename(file.relativePath);
    if (name !== 'pom.xml' && name !== 'build.gradle' && name !== 'build.gradle.kts') {
      continue;
    }
    const text = await readSmallTextFile(`${root}/${file.relativePath}`);
    if (text === null) {
      continue;
    }
    const lower = text.toLowerCase();
    for (const [token, framework] of Object.entries(JAVA_FRAMEWORKS)) {
      if (lower.includes(token)) {
        addEvidence(frameworks, framework, file.relativePath);
      }
    }
  }
}

export async function discoverProject(
  root: string,
  files: readonly WalkedFile[],
): Promise<ProjectDiscovery> {
  const names = new Set(files.map((file) => basename(file.relativePath)));
  const manifests = [...names].filter((name) => MANIFEST_FILENAMES.has(name)).sort();
  const configFiles = files
    .filter(
      (file) =>
        isConfigPath(file.relativePath) && !MANIFEST_FILENAMES.has(basename(file.relativePath)),
    )
    .map((file) => file.relativePath)
    .sort();

  const { packageJson, warnings } = await readPackageJson(root, manifests);
  const packageManagers = new Map<string, Set<string>>();
  const buildSystems = new Map<string, Set<string>>();
  const frameworks = new Map<string, Set<string>>();

  if (packageJson?.packageManager && typeof packageJson.packageManager === 'string') {
    const manager = packageJson.packageManager.split('@')[0];
    if (manager) {
      addEvidence(
        packageManagers,
        manager,
        `package.json packageManager=${packageJson.packageManager}`,
      );
    }
  }
  if (names.has('pnpm-lock.yaml')) addEvidence(packageManagers, 'pnpm', 'pnpm-lock.yaml');
  if (names.has('pnpm-workspace.yaml')) addEvidence(packageManagers, 'pnpm', 'pnpm-workspace.yaml');
  if (names.has('yarn.lock')) addEvidence(packageManagers, 'yarn', 'yarn.lock');
  if (names.has('package-lock.json')) addEvidence(packageManagers, 'npm', 'package-lock.json');
  if (names.has('bun.lock') || names.has('bun.lockb'))
    {addEvidence(packageManagers, 'bun', 'bun lockfile');}
  if (names.has('requirements.txt')) addEvidence(packageManagers, 'pip', 'requirements.txt');
  if (names.has('Pipfile.lock')) addEvidence(packageManagers, 'pipenv', 'Pipfile.lock');
  if (names.has('poetry.lock')) addEvidence(packageManagers, 'poetry', 'poetry.lock');
  if (names.has('uv.lock')) addEvidence(packageManagers, 'uv', 'uv.lock');
  if (names.has('Cargo.toml')) addEvidence(packageManagers, 'cargo', 'Cargo.toml');
  if (names.has('go.mod')) addEvidence(packageManagers, 'go modules', 'go.mod');
  if (names.has('pom.xml')) addEvidence(packageManagers, 'maven', 'pom.xml');
  if (names.has('build.gradle') || names.has('build.gradle.kts')) {
    addEvidence(packageManagers, 'gradle', 'Gradle build file');
  }
  if (names.has('composer.json')) addEvidence(packageManagers, 'composer', 'composer.json');
  if (names.has('Gemfile')) addEvidence(packageManagers, 'bundler', 'Gemfile');
  if (names.has('mix.exs')) addEvidence(packageManagers, 'hex', 'mix.exs');
  if (names.has('deno.json') || names.has('deno.jsonc'))
    {addEvidence(packageManagers, 'deno', 'deno.json');}

  if (packageJson && typeof packageJson.scripts === 'object' && packageJson.scripts !== null) {
    const scripts = packageJson.scripts as Record<string, unknown>;
    for (const script of ['build', 'test', 'lint']) {
      if (typeof scripts[script] === 'string') {
        addEvidence(buildSystems, 'package scripts', `package.json#scripts.${script}`);
      }
    }
  }
  if (names.has('tsup.config.ts') || names.has('tsup.config.js'))
    {addEvidence(buildSystems, 'tsup', 'tsup config');}
  if (files.some((file) => /^vite\.config\.[cm]?[jt]s$/.test(basename(file.relativePath)))) {
    addEvidence(buildSystems, 'Vite', 'Vite config');
  }
  if (files.some((file) => /^webpack\.config\.[cm]?[jt]s$/.test(basename(file.relativePath)))) {
    addEvidence(buildSystems, 'Webpack', 'Webpack config');
  }
  if (files.some((file) => /^rollup\.config\.[cm]?[jt]s$/.test(basename(file.relativePath)))) {
    addEvidence(buildSystems, 'Rollup', 'Rollup config');
  }
  if (names.has('turbo.json')) addEvidence(buildSystems, 'Turborepo', 'turbo.json');
  if (names.has('nx.json')) addEvidence(buildSystems, 'Nx', 'nx.json');
  if (names.has('Makefile')) addEvidence(buildSystems, 'Make', 'Makefile');
  if (names.has('CMakeLists.txt')) addEvidence(buildSystems, 'CMake', 'CMakeLists.txt');
  if (names.has('Cargo.toml')) addEvidence(buildSystems, 'Cargo', 'Cargo.toml');
  if (names.has('go.mod')) addEvidence(buildSystems, 'Go toolchain', 'go.mod');
  if (names.has('pom.xml')) addEvidence(buildSystems, 'Maven', 'pom.xml');
  if (names.has('build.gradle') || names.has('build.gradle.kts')) {
    addEvidence(buildSystems, 'Gradle', 'Gradle build file');
  }

  if (packageJson) {
    addDependencyFrameworks(packageJson, frameworks);
  }
  detectConfigFrameworks(files, frameworks);
  await detectPythonFrameworks(root, files, frameworks);
  await detectCargoFrameworks(root, files, frameworks);
  await detectGoFrameworks(root, files, frameworks);
  await detectJavaFrameworks(root, files, frameworks);

  const languageCounts = new Map<string, { files: number; bytes: number }>();
  for (const file of files) {
    const language = detectLanguage(file.relativePath);
    if (language === null) {
      continue;
    }
    const current = languageCounts.get(language.id) ?? { files: 0, bytes: 0 };
    current.files += 1;
    current.bytes += file.sizeBytes;
    languageCounts.set(language.id, current);
  }
  const languages: LanguageSummary[] = LANGUAGE_ADAPTERS.map((language) => {
    const counts = languageCounts.get(language.id) ?? { files: 0, bytes: 0 };
    return {
      id: language.id,
      name: language.name,
      files: counts.files,
      bytes: counts.bytes,
      analysisLevel: language.analysisLevel,
      parserAvailable: language.parserAvailable,
      limitations: language.limitations,
    };
  })
    .filter((language) => language.files > 0)
    .sort((left, right) => right.files - left.files || left.name.localeCompare(right.name));

  return {
    root,
    name: basename(root),
    languages,
    manifests,
    configFiles,
    sourceDirectories: directorySet(files, SOURCE_DIRECTORY_NAMES),
    testDirectories: directorySet(files, TEST_DIRECTORY_NAMES),
    documentationDirectories: directorySet(files, DOCUMENTATION_DIRECTORY_NAMES),
    workspacePackages: workspacePackageSet(files),
    packageManagers: toEvidenceItems(packageManagers),
    buildSystems: toEvidenceItems(buildSystems),
    frameworks: toEvidenceItems(frameworks),
    warnings: [
      ...warnings,
      'Whaleum Phase 1 performs inventory analysis only; symbol, import, and reference extraction is not implemented.',
    ],
  };
}

export function configFileCount(files: readonly WalkedFile[]): number {
  return files.filter((file) => CONFIG_FILENAMES.has(basename(file.relativePath))).length;
}
