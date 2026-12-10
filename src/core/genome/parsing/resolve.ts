import { builtinModules } from 'node:module';
import { isAbsolute, posix } from 'node:path';

import { readJsonFile, readTextFile } from '../../../shared/utils/fs.js';
import { truncate } from '../../../shared/utils/text.js';
import type { DependencyResolution } from '../../../shared/genome.js';
import type { ExtractedImport } from './extract.js';

export interface WorkspacePackage {
  name: string;
  directory: string;
  entries: string[];
}

export interface ResolutionContext {
  root: string;
  inventoryPaths: ReadonlySet<string>;
  suffixIndex: ReadonlyMap<string, readonly string[]>;
  filesByDirectory: ReadonlyMap<string, readonly string[]>;
  packageDependencies: ReadonlySet<string>;
  workspacePackages: ReadonlyMap<string, WorkspacePackage>;
  goModulePath: string | null;
}

export interface ResolvedDependency extends ExtractedImport {
  toPath: string | null;
  resolution: DependencyResolution;
  isExternal: boolean;
  evidence: string;
}

interface ResolutionOutcome {
  toPath: string | null;
  resolution: DependencyResolution;
  evidence: string;
  isExternal?: boolean;
}

const ECMA_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.json'];
const ECMA_EXTENSION_SET = new Set(ECMA_EXTENSIONS);
const RUST_MODULE_ROOTS = ['std', 'core', 'alloc'];
const JAVA_BUILTIN_PREFIXES = ['java.', 'javax.', 'jdk.', 'sun.', 'com.sun.'];
const NODE_BUILTINS = new Set(builtinModules);

const PYTHON_STDLIB = new Set([
  'abc',
  'argparse',
  'array',
  'asyncio',
  'atexit',
  'base64',
  'binascii',
  'bisect',
  'builtins',
  'calendar',
  'cmath',
  'codecs',
  'collections',
  'concurrent',
  'configparser',
  'contextlib',
  'copy',
  'csv',
  'ctypes',
  'dataclasses',
  'datetime',
  'decimal',
  'difflib',
  'dis',
  'email',
  'enum',
  'errno',
  'faulthandler',
  'filecmp',
  'fileinput',
  'fnmatch',
  'fractions',
  'functools',
  'gc',
  'getopt',
  'getpass',
  'gettext',
  'glob',
  'gzip',
  'hashlib',
  'heapq',
  'hmac',
  'html',
  'http',
  'importlib',
  'inspect',
  'io',
  'ipaddress',
  'itertools',
  'json',
  'keyword',
  'linecache',
  'locale',
  'logging',
  'lzma',
  'mailbox',
  'math',
  'mimetypes',
  'multiprocessing',
  'numbers',
  'operator',
  'os',
  'pathlib',
  'pickle',
  'pkgutil',
  'platform',
  'plistlib',
  'pprint',
  'profile',
  'queue',
  'random',
  're',
  'readline',
  'reprlib',
  'secrets',
  'select',
  'selectors',
  'shelve',
  'shlex',
  'shutil',
  'signal',
  'site',
  'smtplib',
  'socket',
  'sqlite3',
  'ssl',
  'stat',
  'statistics',
  'string',
  'stringprep',
  'struct',
  'subprocess',
  'sys',
  'sysconfig',
  'tarfile',
  'tempfile',
  'textwrap',
  'threading',
  'time',
  'timeit',
  'tkinter',
  'token',
  'tokenize',
  'traceback',
  'tracemalloc',
  'types',
  'typing',
  'unicodedata',
  'unittest',
  'urllib',
  'uuid',
  'venv',
  'warnings',
  'wave',
  'weakref',
  'webbrowser',
  'xml',
  'xmlrpc',
  'zipfile',
  'zipimport',
  'zlib',
  'zoneinfo',
]);

function normalizeRelativePath(value: string): string {
  const normalized = posix.normalize(value.replaceAll('\\', '/')).replace(/^\.\/+/, '');
  return normalized === '.' ? '' : normalized;
}

function joinRelative(base: string, path: string): string {
  return normalizeRelativePath(base.length === 0 ? path : posix.join(base, path));
}

function escapesRoot(path: string): boolean {
  return path === '..' || path.startsWith('../') || isAbsolute(path);
}

function suffixIndexFor(paths: readonly string[]): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const path of paths) {
    const segments = path.split('/');
    for (let start = 0; start < segments.length; start += 1) {
      const suffix = segments.slice(start).join('/');
      const existing = index.get(suffix);
      if (existing === undefined) {
        index.set(suffix, [path]);
      } else {
        existing.push(path);
      }
    }
  }
  return index;
}

function filesByDirectory(paths: readonly string[]): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const path of paths) {
    const directory = posix.dirname(path);
    const key = directory === '.' ? '' : directory;
    const existing = index.get(key);
    if (existing === undefined) {
      index.set(key, [path]);
    } else {
      existing.push(path);
    }
  }
  return index;
}

function dependencyNamesFromManifest(value: unknown): string[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return [];
  }
  const manifest = value as Record<string, unknown>;
  const names = new Set<string>();
  for (const field of [
    'dependencies',
    'devDependencies',
    'peerDependencies',
    'optionalDependencies',
  ]) {
    const dependencies = manifest[field];
    if (dependencies === null || typeof dependencies !== 'object' || Array.isArray(dependencies)) {
      continue;
    }
    for (const name of Object.keys(dependencies)) {
      names.add(name);
    }
  }
  return [...names];
}

function manifestName(value: unknown): string | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const name = (value as Record<string, unknown>).name;
  return typeof name === 'string' && name.trim().length > 0 ? name.trim() : null;
}

function manifestEntries(value: unknown): string[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return [];
  }
  const manifest = value as Record<string, unknown>;
  const entries: string[] = [];
  for (const field of ['source', 'module', 'main', 'types']) {
    const entry = manifest[field];
    if (typeof entry === 'string' && entry.trim().length > 0) {
      entries.push(normalizeRelativePath(entry.trim()));
    }
  }
  return [...new Set(entries)];
}

export async function createResolutionContext(
  root: string,
  filePaths: readonly string[],
): Promise<ResolutionContext> {
  const inventoryPaths = new Set(filePaths);
  const packageDependencies = new Set<string>();
  const workspacePackages = new Map<string, WorkspacePackage>();

  const manifests = filePaths
    .filter((path) => path === 'package.json' || path.endsWith('/package.json'))
    .slice(0, 200);
  for (const path of manifests) {
    let manifest: unknown;
    try {
      manifest = await readJsonFile(`${root}/${path}`);
    } catch {
      continue;
    }
    for (const name of dependencyNamesFromManifest(manifest)) {
      packageDependencies.add(name);
    }
    const name = manifestName(manifest);
    if (name !== null) {
      workspacePackages.set(name, {
        name,
        directory: normalizeRelativePath(posix.dirname(path)),
        entries: manifestEntries(manifest),
      });
    }
  }

  let goModulePath: string | null = null;
  try {
    const goMod = await readTextFile(`${root}/go.mod`);
    if (goMod !== null) {
      const match = /^\s*module\s+(\S+)\s*$/m.exec(goMod);
      goModulePath = match?.[1] ?? null;
    }
  } catch {
    goModulePath = null;
  }

  return {
    root,
    inventoryPaths,
    suffixIndex: suffixIndexFor(filePaths),
    filesByDirectory: filesByDirectory(filePaths),
    packageDependencies,
    workspacePackages,
    goModulePath,
  };
}

function findFirstExisting(context: ResolutionContext, candidates: readonly string[]): string | null {
  for (const candidate of candidates) {
    if (context.inventoryPaths.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

function moduleCandidates(base: string): string[] {
  const candidates: string[] = [];
  if (base.length === 0) {
    return candidates;
  }
  candidates.push(base);
  const extension = posix.extname(base);
  if (ECMA_EXTENSION_SET.has(extension)) {
    const stem = base.slice(0, -extension.length);
    if (extension === '.js' || extension === '.jsx' || extension === '.mjs' || extension === '.cjs') {
      for (const alternative of ['.ts', '.tsx', '.mts', '.cts']) {
        candidates.push(`${stem}${alternative}`);
      }
    }
  } else {
    for (const alternative of ECMA_EXTENSIONS) {
      candidates.push(`${base}${alternative}`);
    }
    for (const alternative of ECMA_EXTENSIONS) {
      candidates.push(`${base}/index${alternative}`);
    }
  }
  return [...new Set(candidates)];
}

function uniqueSuffixMatch(
  context: ResolutionContext,
  suffixes: readonly string[],
): { path: string | null; ambiguous: string[] } {
  for (const suffix of suffixes) {
    const matches = context.suffixIndex.get(suffix) ?? [];
    if (matches.length === 1) {
      const match = matches[0];
      if (match !== undefined) {
        return { path: match, ambiguous: [] };
      }
    }
    if (matches.length > 1) {
      return { path: null, ambiguous: matches.slice(0, 4) };
    }
  }
  return { path: null, ambiguous: [] };
}

function resolved(path: string, reason: string): ResolutionOutcome {
  return {
    toPath: path,
    resolution: 'resolved',
    evidence: `${reason}; resolved to '${path}'`,
  };
}

function unresolved(reason: string): ResolutionOutcome {
  return { toPath: null, resolution: 'unresolved', evidence: reason };
}

function external(reason: string): ResolutionOutcome {
  return { toPath: null, resolution: 'external', evidence: reason, isExternal: true };
}

function builtin(reason: string): ResolutionOutcome {
  return { toPath: null, resolution: 'builtin', evidence: reason };
}

function packageNameFromSpecifier(specifier: string): string {
  if (specifier.startsWith('@')) {
    const [scope, name] = specifier.split('/');
    return name === undefined ? (scope ?? specifier) : `${scope}/${name}`;
  }
  return specifier.split('/')[0] ?? specifier;
}

function resolveEcma(context: ResolutionContext, fromPath: string, specifier: string): ResolutionOutcome {
  const nodeBuiltin = specifier.startsWith('node:') ? specifier.slice(5) : specifier;
  if (NODE_BUILTINS.has(nodeBuiltin) || NODE_BUILTINS.has(nodeBuiltin.split('/')[0] ?? '')) {
    return builtin(`Node.js built-in module '${nodeBuiltin}'`);
  }
  if (specifier.startsWith('.')) {
    const base = joinRelative(posix.dirname(fromPath), specifier);
    if (escapesRoot(base)) {
      return unresolved('relative specifier escapes the project root');
    }
    const match = findFirstExisting(context, moduleCandidates(base));
    return match === null
      ? unresolved(`relative specifier not found in the project inventory ('${base}')`)
      : resolved(match, 'relative specifier');
  }
  if (specifier.startsWith('/')) {
    return unresolved('absolute module specifiers are not supported');
  }

  const workspaceNames = [...context.workspacePackages.keys()].sort(
    (left, right) => right.length - left.length || left.localeCompare(right),
  );
  for (const name of workspaceNames) {
    const workspace = context.workspacePackages.get(name);
    if (workspace === undefined) {
      continue;
    }
    if (specifier !== name && !specifier.startsWith(`${name}/`)) {
      continue;
    }
    const remainder = normalizeRelativePath(specifier.slice(name.length).replace(/^\//, ''));
    const bases: string[] = [];
    if (remainder.length > 0) {
      bases.push(joinRelative(workspace.directory, remainder));
    } else {
      for (const entry of workspace.entries) {
        bases.push(joinRelative(workspace.directory, entry));
      }
      bases.push(joinRelative(workspace.directory, 'src/index'));
      bases.push(joinRelative(workspace.directory, 'index'));
    }
    for (const base of bases) {
      const match = findFirstExisting(context, moduleCandidates(base));
      if (match !== null) {
        return resolved(match, `workspace package '${name}'`);
      }
    }
    return unresolved(`workspace package '${name}' does not expose the requested path in the inventory`);
  }

  const packageName = packageNameFromSpecifier(specifier);
  if (context.packageDependencies.has(packageName)) {
    return external(`declared dependency '${packageName}' in a package.json manifest`);
  }
  return unresolved(
    `bare specifier '${specifier}' is not a workspace package or a declared dependency`,
  );
}

function pythonCandidates(base: string): string[] {
  const candidates: string[] = [];
  if (base.endsWith('.py') || base.endsWith('.pyi')) {
    candidates.push(base);
  }
  candidates.push(`${base}.py`, `${base}.pyi`, `${base}/__init__.py`, `${base}/__init__.pyi`);
  return [...new Set(candidates)];
}

function resolvePython(context: ResolutionContext, fromPath: string, specifier: string): ResolutionOutcome {
  if (specifier.startsWith('.')) {
    const dots = /^\.+/.exec(specifier)?.[0].length ?? 0;
    const rest = specifier.slice(dots).replaceAll('.', '/');
    let base = posix.dirname(fromPath);
    for (let level = 1; level < dots; level += 1) {
      base = posix.dirname(base);
    }
    const target = rest.length > 0 ? joinRelative(base, rest) : joinRelative(base, '__init__');
    if (escapesRoot(target)) {
      return unresolved('relative Python import escapes the project root');
    }
    const match = findFirstExisting(context, pythonCandidates(target));
    return match === null
      ? unresolved(`relative Python module not found in the project inventory ('${target}')`)
      : resolved(match, 'relative Python import');
  }

  const modulePath = specifier.replaceAll('.', '/');
  const direct: string[] = [];
  direct.push(...pythonCandidates(modulePath));
  for (const prefix of ['src', 'lib', 'app']) {
    direct.push(...pythonCandidates(`${prefix}/${modulePath}`));
  }
  const directMatch = findFirstExisting(context, direct);
  if (directMatch !== null) {
    return resolved(directMatch, 'Python module path');
  }
  const suffix = uniqueSuffixMatch(context, [
    `${modulePath}.py`,
    `${modulePath}.pyi`,
    `${modulePath}/__init__.py`,
    `${modulePath}/__init__.pyi`,
  ]);
  if (suffix.path !== null) {
    return resolved(suffix.path, 'Python module suffix match');
  }
  if (suffix.ambiguous.length > 0) {
    return unresolved(
      `Python module '${specifier}' is ambiguous: ${suffix.ambiguous.join(', ')}`,
    );
  }
  const topLevel = specifier.split('.')[0] ?? specifier;
  if (PYTHON_STDLIB.has(topLevel)) {
    return builtin(`Python standard library module '${topLevel}' (curated built-in name list)`);
  }
  return external(
    `Python module '${specifier}' is not in the project inventory; installed distributions are not inspected`,
  );
}

function firstGoFileIn(context: ResolutionContext, directory: string): string | null {
  const files = context.filesByDirectory.get(directory) ?? [];
  return files.find((path) => path.endsWith('.go')) ?? null;
}

function resolveGo(context: ResolutionContext, fromPath: string, specifier: string): ResolutionOutcome {
  if (specifier.startsWith('.')) {
    const target = joinRelative(posix.dirname(fromPath), specifier);
    if (escapesRoot(target)) {
      return unresolved('relative Go import escapes the project root');
    }
    const file = firstGoFileIn(context, target);
    return file === null
      ? unresolved(`relative Go package not found in the inventory ('${target}')`)
      : resolved(file, 'relative Go package (representative file)');
  }
  if (context.goModulePath !== null) {
    const modulePath = context.goModulePath;
    if (specifier === modulePath || specifier.startsWith(`${modulePath}/`)) {
      const directory = normalizeRelativePath(specifier.slice(modulePath.length).replace(/^\//, ''));
      const file = firstGoFileIn(context, directory);
      return file === null
        ? unresolved(`Go package '${specifier}' has no indexed .go files`)
        : resolved(file, `Go package in module '${modulePath}' (representative file)`);
    }
  }
  const first = specifier.split('/')[0] ?? specifier;
  if (!first.includes('.')) {
    return builtin(`Go standard library package '${specifier}'`);
  }
  return external(`external Go module '${specifier}' (module dependencies are not inspected)`);
}

function rustModuleDirectory(fromPath: string): string {
  const directory = posix.dirname(fromPath);
  const base = posix.basename(fromPath);
  if (base === 'mod.rs' || base === 'lib.rs' || base === 'main.rs') {
    return normalizeRelativePath(directory);
  }
  const stem = base.replace(/\.rs$/, '');
  return normalizeRelativePath(joinRelative(directory, stem));
}

function rustCandidates(base: string): string[] {
  const candidates: string[] = [];
  if (base.length > 0) {
    candidates.push(`${base}.rs`, `${base}/mod.rs`, `${base}/lib.rs`);
  }
  return candidates;
}

function resolveRust(context: ResolutionContext, fromPath: string, specifier: string): ResolutionOutcome {
  const cleaned = specifier
    .replace(/::\{[^}]*\}$/, '')
    .replace(/::\*$/, '')
    .replace(/::+$/, '');
  const segments = cleaned.split('::').filter((segment) => segment.length > 0);
  const root = segments[0] ?? '';
  if (RUST_MODULE_ROOTS.includes(root)) {
    return builtin(`Rust standard library path '${root}'`);
  }
  const rest = segments.slice(1).join('/');
  if (root === 'crate') {
    if (rest.length === 0) {
      return unresolved('crate-root import has no single file target');
    }
    const match = findFirstExisting(context, [
      ...rustCandidates(`src/${rest}`),
      ...rustCandidates(rest),
    ]);
    return match === null
      ? unresolved(`Rust crate module path '${rest}' was not found in the inventory`)
      : resolved(match, 'Rust crate module path');
  }
  if (root === 'self' || root === 'super') {
    let base = rustModuleDirectory(fromPath);
    if (root === 'super') {
      let supers = 1;
      while (segments[supers] === 'super') {
        supers += 1;
      }
      for (let level = 0; level < supers; level += 1) {
        base = normalizeRelativePath(posix.dirname(base));
      }
      const remaining = segments.slice(supers).join('/');
      if (remaining.length === 0) {
        return unresolved('Rust parent-module glob import has no single file target');
      }
      const match = findFirstExisting(context, rustCandidates(joinRelative(base, remaining)));
      return match === null
        ? unresolved(`Rust parent-module path '${remaining}' was not found in the inventory`)
        : resolved(match, 'Rust super module path');
    }
    if (rest.length === 0) {
      return unresolved('Rust self import has no single file target');
    }
    const match = findFirstExisting(context, rustCandidates(joinRelative(base, rest)));
    return match === null
      ? unresolved(`Rust self module path '${rest}' was not found in the inventory`)
      : resolved(match, 'Rust self module path');
  }
  return external(`external Rust crate '${root}' (Cargo dependencies are not inspected)`);
}

function resolveJava(context: ResolutionContext, specifier: string): ResolutionOutcome {
  const wildcard = specifier.endsWith('.*');
  const withoutWildcard = wildcard ? specifier.slice(0, -2) : specifier;
  if (JAVA_BUILTIN_PREFIXES.some((prefix) => `${withoutWildcard}.`.startsWith(prefix))) {
    return builtin(`Java standard library package '${withoutWildcard}'`);
  }
  if (wildcard) {
    return unresolved(
      `wildcard import '${specifier}' cannot be mapped to a single project file`,
    );
  }
  const relativePath = `${withoutWildcard.replaceAll('.', '/')}.java`;
  if (context.inventoryPaths.has(relativePath)) {
    return resolved(relativePath, 'Java type path');
  }
  const matches = context.suffixIndex.get(relativePath) ?? [];
  if (matches.length === 1) {
    const match = matches[0];
    if (match !== undefined) {
      return resolved(match, 'Java type suffix match');
    }
  }
  if (matches.length > 1) {
    return unresolved(`Java type '${specifier}' is ambiguous: ${matches.slice(0, 4).join(', ')}`);
  }
  const parentSegments = withoutWildcard.split('.');
  if (parentSegments.length > 1) {
    parentSegments.pop();
    const enclosingPath = `${parentSegments.join('/')}.java`;
    const enclosing = context.suffixIndex.get(enclosingPath) ?? [];
    if (enclosing.length === 1) {
      const match = enclosing[0];
      if (match !== undefined) {
        return resolved(match, 'Java nested type mapped to its enclosing file');
      }
    }
  }
  return external(
    `Java type '${specifier}' is not in the project inventory; classpath archives are not inspected`,
  );
}

function resolveC(context: ResolutionContext, fromPath: string, specifier: string): ResolutionOutcome {
  const isAngle = specifier.startsWith('<');
  const cleaned = specifier.replace(/^<|>$/g, '').replace(/^"|"$/g, '');
  if (isAngle) {
    return external(`angle-bracket include '${cleaned}' (system or external header)`);
  }
  const directory = posix.dirname(fromPath);
  const candidates = [
    joinRelative(directory, cleaned),
    normalizeRelativePath(cleaned),
    joinRelative('include', cleaned),
    joinRelative('src', cleaned),
  ];
  const match = findFirstExisting(context, candidates);
  return match === null
    ? unresolved(`quoted include '${cleaned}' was not found in the project inventory`)
    : resolved(match, 'quoted include');
}

function outcomeFor(
  language: string,
  context: ResolutionContext,
  fromPath: string,
  specifier: string,
): ResolutionOutcome {
  switch (language) {
    case 'typescript':
    case 'javascript':
      return resolveEcma(context, fromPath, specifier);
    case 'python':
      return resolvePython(context, fromPath, specifier);
    case 'go':
      return resolveGo(context, fromPath, specifier);
    case 'rust':
      return resolveRust(context, fromPath, specifier);
    case 'java':
      return resolveJava(context, specifier);
    case 'c':
    case 'cpp':
      return resolveC(context, fromPath, specifier);
    default:
      return unresolved(`no import resolver is implemented for language '${language}'`);
  }
}

export function resolveImport(
  context: ResolutionContext,
  language: string,
  fromPath: string,
  dependency: ExtractedImport,
): ResolvedDependency {
  const outcome = outcomeFor(language, context, fromPath, dependency.specifier);
  return {
    ...dependency,
    toPath: outcome.toPath,
    resolution: outcome.resolution,
    isExternal: outcome.isExternal === true,
    evidence: truncate(`${dependency.evidence}: ${outcome.evidence}`, 400),
  };
}
