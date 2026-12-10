import type Parser from 'web-tree-sitter';

import {
  isSymbolKind,
  type DependencyKind,
  type SymbolKind,
} from '../../../shared/genome.js';
import { truncate } from '../../../shared/utils/text.js';
import type { LoadedGrammar } from './runtime.js';

export interface ExtractedSymbol {
  kind: SymbolKind;
  name: string;
  qualifiedName: string;
  signature: string | null;
  startLine: number;
  startColumn: number;
  endLine: number;
  endColumn: number;
  isExported: boolean | null;
  exportEvidence: string | null;
  metadata: unknown;
}

export interface ExtractedImport {
  specifier: string;
  kind: DependencyKind;
  line: number;
  evidence: string;
}

export interface ExtractionResult {
  symbols: ExtractedSymbol[];
  imports: ExtractedImport[];
  syntaxErrors: number;
}

interface RawSymbol {
  kind: SymbolKind;
  name: string;
  signature: string | null;
  startIndex: number;
  endIndex: number;
  startLine: number;
  startColumn: number;
  endLine: number;
  endColumn: number;
  isExported: boolean | null;
  exportEvidence: string | null;
  nodeType: string;
  metadata: Record<string, string | boolean>;
}

const KIND_PRIORITY: Record<SymbolKind, number> = {
  class: 70,
  interface: 68,
  struct: 68,
  union: 68,
  enum: 68,
  trait: 68,
  impl: 66,
  namespace: 60,
  module: 60,
  method: 50,
  function: 45,
  type: 40,
  variable: 20,
};

const CONTAINER_KINDS = new Set<SymbolKind>([
  'class',
  'interface',
  'struct',
  'union',
  'enum',
  'trait',
  'impl',
  'module',
  'namespace',
]);

function contains(container: RawSymbol, symbol: RawSymbol): boolean {
  return (
    container.startIndex <= symbol.startIndex &&
    container.endIndex >= symbol.endIndex &&
    (container.startIndex !== symbol.startIndex || container.endIndex !== symbol.endIndex)
  );
}

function signatureFor(node: Parser.SyntaxNode): string | null {
  const body = node.childForFieldName('body');
  const text = body === null ? node.text : node.text.slice(0, body.startIndex - node.startIndex);
  const normalized = text
    .replace(/\s+/g, ' ')
    .replace(/[{;:]\s*$/, '')
    .trim();
  if (normalized.length === 0) {
    return null;
  }
  return truncate(normalized, 300);
}

function hasAncestor(node: Parser.SyntaxNode, types: ReadonlySet<string>): boolean {
  let current = node.parent;
  while (current !== null) {
    if (types.has(current.type)) {
      return true;
    }
    current = current.parent;
  }
  return false;
}

function exportEvidenceFor(
  grammar: LoadedGrammar,
  kind: SymbolKind,
  name: string,
  node: Parser.SyntaxNode,
): { isExported: boolean | null; evidence: string | null } {
  const language = grammar.spec.language;
  if (language === 'typescript' || language === 'javascript') {
    if (name.startsWith('#')) {
      return { isExported: false, evidence: 'private class member (# name)' };
    }
    if (/\b(private|protected)\b/.test(signatureFor(node) ?? '')) {
      return { isExported: false, evidence: 'private/protected visibility modifier' };
    }
    const exported = hasAncestor(node, new Set(['export_statement']));
    return {
      isExported: exported,
      evidence: exported ? 'export statement' : 'no export statement',
    };
  }
  if (language === 'go') {
    const first = name.charAt(0);
    const exported = first.length > 0 && first === first.toUpperCase() && first !== first.toLowerCase();
    return {
      isExported: exported,
      evidence: 'capitalized identifier (Go export convention)',
    };
  }
  if (language === 'rust') {
    if (kind === 'impl') {
      return { isExported: null, evidence: 'impl block (no export semantics)' };
    }
    if (/^\s*pub(\s|\()/.test(node.text)) {
      return { isExported: true, evidence: 'pub visibility modifier' };
    }
    if (hasAncestor(node, new Set(['trait_item']))) {
      return { isExported: true, evidence: 'trait member (trait visibility applies)' };
    }
    return { isExported: false, evidence: 'no pub modifier' };
  }
  if (language === 'python') {
    if (hasAncestor(node, new Set(['function_definition']))) {
      return { isExported: null, evidence: 'nested function (not a module export)' };
    }
    if (name.startsWith('_')) {
      return { isExported: false, evidence: 'leading underscore (private by convention)' };
    }
    return { isExported: true, evidence: 'public by naming convention (no leading underscore)' };
  }
  if (language === 'java') {
    if (
      kind === 'method' &&
      hasAncestor(node, new Set(['interface_declaration', 'annotation_type_declaration']))
    ) {
      return { isExported: true, evidence: 'interface member (implicitly public)' };
    }
    const header = signatureFor(node) ?? node.text;
    if (/\bpublic\b/.test(header)) {
      return { isExported: true, evidence: 'public visibility modifier' };
    }
    if (/\bprotected\b/.test(header)) {
      return { isExported: false, evidence: 'protected visibility modifier' };
    }
    if (/\bprivate\b/.test(header)) {
      return { isExported: false, evidence: 'private visibility modifier' };
    }
    return { isExported: false, evidence: 'package-private visibility (no public modifier)' };
  }
  if (language === 'c' || language === 'cpp') {
    return { isExported: null, evidence: 'C/C++ linkage visibility is not analysed' };
  }
  return { isExported: null, evidence: null };
}

function collectRawSymbols(grammar: LoadedGrammar, root: Parser.SyntaxNode): RawSymbol[] {
  const symbols: RawSymbol[] = [];
  for (const match of grammar.definitionQuery.matches(root)) {
    const definition = match.captures.find((capture) => capture.name.startsWith('definition.'));
    const nameCapture = match.captures.find((capture) => capture.name === 'name');
    const receiverCapture = match.captures.find((capture) => capture.name === 'receiver');
    if (definition === undefined || nameCapture === undefined) {
      continue;
    }
    const kindText = definition.name.slice('definition.'.length);
    if (!isSymbolKind(kindText)) {
      continue;
    }
    const name = nameCapture.node.text.trim();
    if (name.length === 0) {
      continue;
    }
    const node = definition.node;
    const exportInfo = exportEvidenceFor(grammar, kindText, name, node);
    const metadata: Record<string, string | boolean> = { nodeType: node.type };
    if (receiverCapture !== undefined) {
      metadata.receiver = receiverCapture.node.text;
    }
    if (node.type === 'constructor_declaration') {
      metadata.isConstructor = true;
    }
    symbols.push({
      kind: kindText,
      name,
      signature: signatureFor(node),
      startIndex: node.startIndex,
      endIndex: node.endIndex,
      startLine: node.startPosition.row + 1,
      startColumn: node.startPosition.column + 1,
      endLine: node.endPosition.row + 1,
      endColumn: node.endPosition.column + 1,
      isExported: exportInfo.isExported,
      exportEvidence: exportInfo.evidence,
      nodeType: node.type,
      metadata,
    });
  }
  return symbols;
}

function deduplicateSymbols(symbols: readonly RawSymbol[]): RawSymbol[] {
  const byLocation = new Map<string, RawSymbol>();
  for (const symbol of symbols) {
    const key = `${symbol.startIndex}:${symbol.endIndex}:${symbol.name}`;
    const existing = byLocation.get(key);
    if (
      existing === undefined ||
      KIND_PRIORITY[symbol.kind] > KIND_PRIORITY[existing.kind]
    ) {
      byLocation.set(key, symbol);
    }
  }
  return [...byLocation.values()].sort(
    (left, right) =>
      left.startIndex - right.startIndex ||
      right.endIndex - left.endIndex ||
      KIND_PRIORITY[right.kind] - KIND_PRIORITY[left.kind] ||
      left.name.localeCompare(right.name),
  );
}

function finalizeSymbols(symbols: readonly RawSymbol[]): ExtractedSymbol[] {
  const ordered = deduplicateSymbols(symbols);
  const finalized: Array<RawSymbol & { qualifiedName: string }> = [];
  for (const symbol of ordered) {
    let parent: (RawSymbol & { qualifiedName: string }) | null = null;
    for (let index = finalized.length - 1; index >= 0; index -= 1) {
      const candidate = finalized[index];
      if (candidate !== undefined && CONTAINER_KINDS.has(candidate.kind) && contains(candidate, symbol)) {
        parent = candidate;
        break;
      }
    }
    let qualifiedName = symbol.name;
    if (parent !== null) {
      qualifiedName =
        symbol.metadata.isConstructor === true
          ? `${parent.qualifiedName}.constructor`
          : `${parent.qualifiedName}.${symbol.name}`;
    } else if (typeof symbol.metadata.receiver === 'string') {
      qualifiedName = `${symbol.metadata.receiver}.${symbol.name}`;
    }
    finalized.push({ ...symbol, qualifiedName });
  }
  return finalized
    .map((symbol) => ({
      kind: symbol.kind,
      name: symbol.name,
      qualifiedName: symbol.qualifiedName,
      signature: symbol.signature,
      startLine: symbol.startLine,
      startColumn: symbol.startColumn,
      endLine: symbol.endLine,
      endColumn: symbol.endColumn,
      isExported: symbol.isExported,
      exportEvidence: symbol.exportEvidence,
      metadata: symbol.metadata,
    }))
    .sort(
      (left, right) =>
        left.startLine - right.startLine ||
        left.startColumn - right.startColumn ||
        left.endLine - right.endLine ||
        left.name.localeCompare(right.name),
    );
}

function stripQuotes(text: string): string {
  const trimmed = text.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('`') && trimmed.endsWith('`'))
  ) {
    return trimmed.slice(1, -1);
  }
  if (trimmed.startsWith('<') && trimmed.endsWith('>')) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function pythonImportSpecifiers(statement: string): string[] {
  const compact = statement.replace(/\s+/g, ' ').trim().replace(/;$/, '');
  if (compact.startsWith('import ')) {
    return compact
      .slice('import '.length)
      .split(',')
      .map((part) => part.trim().split(/\s+as\s+/)[0]?.trim() ?? '')
      .filter((part) => part.length > 0);
  }
  if (!compact.startsWith('from ')) {
    return [];
  }
  const match = /^from\s+(\S+)\s+import\s+(.+)$/.exec(compact);
  if (match === null) {
    return [];
  }
  const moduleName = match[1] ?? '';
  const importedNames = (match[2] ?? '')
    .replace(/[()]/g, '')
    .split(',')
    .map((part) => part.trim().split(/\s+as\s+/)[0]?.trim() ?? '')
    .filter((part) => part.length > 0);
  if (/^\.+$/.test(moduleName)) {
    return importedNames.map((name) => `${moduleName}${name}`);
  }
  return moduleName.length > 0 ? [moduleName] : [];
}

function javaImportSpecifier(statement: string): string | null {
  const compact = statement.replace(/\s+/g, ' ').trim();
  if (!compact.startsWith('import ')) {
    return null;
  }
  const specifier = compact
    .slice('import '.length)
    .replace(/^static\s+/, '')
    .replace(/;$/, '')
    .trim();
  return specifier.length === 0 ? null : specifier;
}

const IMPORT_KIND_LABEL: Record<DependencyKind, string> = {
  import: 'import',
  export: 're-export',
  include: 'include',
  use: 'use',
  require: 'require call',
};

function collectImports(grammar: LoadedGrammar, root: Parser.SyntaxNode): ExtractedImport[] {
  const imports: ExtractedImport[] = [];
  const seen = new Set<string>();
  const push = (specifier: string, kind: DependencyKind, line: number): void => {
    const normalized = specifier.replace(/\s+/g, ' ').trim();
    if (normalized.length === 0) {
      return;
    }
    const key = `${kind}:${normalized}:${line}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    imports.push({
      specifier: normalized,
      kind,
      line,
      evidence: `${IMPORT_KIND_LABEL[kind]} at line ${line}`,
    });
  };

  for (const match of grammar.importQuery.matches(root)) {
    const source = match.captures.find((capture) => capture.name === 'source');
    const importNode = match.captures.find((capture) => capture.name === 'import');
    const exportNode = match.captures.find((capture) => capture.name === 'export');
    const requireNode = match.captures.find((capture) => capture.name === 'require');
    const includeNode = match.captures.find((capture) => capture.name === 'include');
    const useNode = match.captures.find((capture) => capture.name === 'use');
    const callee = match.captures.find((capture) => capture.name === 'callee');

    if (source !== undefined) {
      const line = source.node.startPosition.row + 1;
      if (includeNode !== undefined) {
        push(source.node.text.trim(), 'include', line);
      } else if (useNode !== undefined) {
        push(stripQuotes(source.node.text), 'use', line);
      } else if (exportNode !== undefined) {
        push(stripQuotes(source.node.text), 'export', line);
      } else if (requireNode !== undefined) {
        if (callee?.node.text === 'require') {
          push(stripQuotes(source.node.text), 'require', line);
        }
      } else if (importNode !== undefined) {
        push(stripQuotes(source.node.text), 'import', line);
      }
      continue;
    }

    // Python import statements are processed from their source text because the grammar
    // represents relative imports and imported names as multiple child nodes.
    const node = importNode?.node ?? match.captures[0]?.node;
    if (node === undefined) {
      continue;
    }
    const line = node.startPosition.row + 1;
    if (grammar.spec.language === 'python') {
      for (const specifier of pythonImportSpecifiers(node.text)) {
        push(specifier, 'import', line);
      }
    } else if (grammar.spec.language === 'java') {
      const specifier = javaImportSpecifier(node.text);
      if (specifier !== null) {
        push(specifier, 'import', line);
      }
    }
  }
  return imports;
}

function countSyntaxErrors(root: Parser.SyntaxNode, maximum = 100): number {
  if (!root.hasError()) {
    return 0;
  }
  let count = 0;
  const stack: Parser.SyntaxNode[] = [root];
  while (stack.length > 0 && count < maximum) {
    const node = stack.pop();
    if (node === undefined) {
      break;
    }
    if (node.type === 'ERROR' || node.isMissing()) {
      count += 1;
    }
    for (const child of node.namedChildren) {
      stack.push(child);
    }
  }
  return count;
}

export function extractFromTree(grammar: LoadedGrammar, root: Parser.SyntaxNode): ExtractionResult {
  const symbols = finalizeSymbols(collectRawSymbols(grammar, root));
  const imports = collectImports(grammar, root);
  return {
    symbols,
    imports,
    syntaxErrors: countSyntaxErrors(root),
  };
}

export async function extractFromSource(
  grammar: LoadedGrammar,
  source: string,
): Promise<ExtractionResult> {
  const tree = grammar.parser.parse(source);
  try {
    return extractFromTree(grammar, tree.rootNode);
  } finally {
    tree.delete();
  }
}
