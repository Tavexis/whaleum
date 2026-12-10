import { extname } from 'node:path';

export type GrammarId =
  | 'typescript'
  | 'tsx'
  | 'javascript'
  | 'python'
  | 'go'
  | 'rust'
  | 'java'
  | 'c'
  | 'cpp';

export interface GrammarSpec {
  id: GrammarId;
  /** Inventory language id reported by the language registry. */
  language: string;
  name: string;
  /** Grammar wasm file inside the tree-sitter-wasms package. */
  wasmFile: string;
  /** Parser identity stored in file_parse_state. */
  parser: string;
  extensions: readonly string[];
  definitionQuery: string;
  importQuery: string;
  limitations: readonly string[];
}

export const PARSER_RUNTIME = 'web-tree-sitter@0.20.8';
export const PARSER_GRAMMAR_PACKAGE = 'tree-sitter-wasms@0.1.13';
export const PARSER_VERSION = `${PARSER_RUNTIME}+${PARSER_GRAMMAR_PACKAGE}`;
export const PARSER_ID = 'tree-sitter-wasm';

const TYPESCRIPT_LIMITATIONS = [
  'Syntax-level extraction only: type-aware resolution, call graphs and references are not analysed.',
  'tsconfig path aliases and project references are not resolved.',
  'Fields, local variables and macro-generated declarations are not extracted.',
] as const;

const TS_DEFINITIONS = `
(function_declaration name: (identifier) @name) @definition.function
(generator_function_declaration name: (identifier) @name) @definition.function
(class_declaration name: (type_identifier) @name) @definition.class
(abstract_class_declaration name: (type_identifier) @name) @definition.class
(interface_declaration name: (type_identifier) @name) @definition.interface
(type_alias_declaration name: (type_identifier) @name) @definition.type
(enum_declaration name: (identifier) @name) @definition.enum
(internal_module name: (identifier) @name) @definition.namespace
(method_definition name: (property_identifier) @name) @definition.method
(method_definition name: (private_property_identifier) @name) @definition.method
(method_signature name: (property_identifier) @name) @definition.method
(abstract_method_signature name: (property_identifier) @name) @definition.method
(program (lexical_declaration (variable_declarator name: (identifier) @name) @definition.variable))
(export_statement declaration: (lexical_declaration (variable_declarator name: (identifier) @name) @definition.variable))
(program (lexical_declaration (variable_declarator name: (identifier) @name value: [(arrow_function) (function_expression)] @function_value) @definition.function))
(export_statement declaration: (lexical_declaration (variable_declarator name: (identifier) @name value: [(arrow_function) (function_expression)] @function_value) @definition.function))
`;

const TS_IMPORTS = `
(import_statement source: (string (string_fragment) @source)) @import
(export_statement source: (string (string_fragment) @source)) @export
(call_expression function: (identifier) @callee arguments: (arguments . (string (string_fragment) @source))) @require
`;

const JAVASCRIPT_DEFINITIONS = `
(function_declaration name: (identifier) @name) @definition.function
(generator_function_declaration name: (identifier) @name) @definition.function
(class_declaration name: (identifier) @name) @definition.class
(method_definition name: (property_identifier) @name) @definition.method
(program (lexical_declaration (variable_declarator name: (identifier) @name) @definition.variable))
(export_statement declaration: (lexical_declaration (variable_declarator name: (identifier) @name) @definition.variable))
(program (lexical_declaration (variable_declarator name: (identifier) @name value: [(arrow_function) (function_expression)] @function_value) @definition.function))
(export_statement declaration: (lexical_declaration (variable_declarator name: (identifier) @name value: [(arrow_function) (function_expression)] @function_value) @definition.function))
`;

const PYTHON_DEFINITIONS = `
(function_definition name: (identifier) @name) @definition.function
(class_definition name: (identifier) @name) @definition.class
`;

const PYTHON_IMPORTS = `
(import_statement) @import
(import_from_statement) @import
`;

const GO_DEFINITIONS = `
(function_declaration name: (identifier) @name) @definition.function
(method_declaration receiver: (parameter_list (parameter_declaration type: (type_identifier) @receiver)) name: (field_identifier) @name) @definition.method
(method_declaration receiver: (parameter_list (parameter_declaration type: (pointer_type (type_identifier) @receiver))) name: (field_identifier) @name) @definition.method
(type_spec name: (type_identifier) @name type: (struct_type)) @definition.struct
(type_spec name: (type_identifier) @name type: (interface_type)) @definition.interface
(type_spec name: (type_identifier) @name) @definition.type
`;

const GO_IMPORTS = `
(import_spec path: (interpreted_string_literal) @source) @import
(import_spec path: (raw_string_literal) @source) @import
`;

const RUST_DEFINITIONS = `
(function_item name: (identifier) @name) @definition.function
(struct_item name: (type_identifier) @name) @definition.struct
(enum_item name: (type_identifier) @name) @definition.enum
(trait_item name: (type_identifier) @name) @definition.trait
(type_item name: (type_identifier) @name) @definition.type
(mod_item name: (identifier) @name) @definition.module
(impl_item type: (type_identifier) @name) @definition.impl
`;

const RUST_IMPORTS = `
(use_declaration argument: (_) @source) @use
`;

const JAVA_DEFINITIONS = `
(class_declaration name: (identifier) @name) @definition.class
(interface_declaration name: (identifier) @name) @definition.interface
(enum_declaration name: (identifier) @name) @definition.enum
(record_declaration name: (identifier) @name) @definition.class
(annotation_type_declaration name: (identifier) @name) @definition.interface
(method_declaration name: (identifier) @name) @definition.method
(constructor_declaration name: (identifier) @name) @definition.method
`;

const JAVA_IMPORTS = `
(import_declaration) @import
`;

const C_DEFINITIONS = `
(function_definition declarator: (function_declarator declarator: (identifier) @name)) @definition.function
(struct_specifier name: (type_identifier) @name body: (field_declaration_list)) @definition.struct
(union_specifier name: (type_identifier) @name body: (field_declaration_list)) @definition.union
(enum_specifier name: (type_identifier) @name body: (enumerator_list)) @definition.enum
(type_definition declarator: (type_identifier) @name) @definition.type
`;

const CPP_DEFINITIONS = `
(function_definition declarator: (function_declarator declarator: (identifier) @name)) @definition.function
(function_definition declarator: (function_declarator declarator: (field_identifier) @name)) @definition.method
(field_declaration declarator: (function_declarator declarator: (field_identifier) @name)) @definition.method
(class_specifier name: (type_identifier) @name) @definition.class
(struct_specifier name: (type_identifier) @name body: (field_declaration_list)) @definition.struct
(enum_specifier name: (type_identifier) @name body: (enumerator_list)) @definition.enum
(namespace_definition name: (namespace_identifier) @name) @definition.namespace
(type_definition declarator: (type_identifier) @name) @definition.type
`;

const C_INCLUDES = `
(preproc_include path: (string_literal) @source) @include
(preproc_include path: (system_lib_string) @source) @include
`;

export const GRAMMAR_SPECS: readonly GrammarSpec[] = [
  {
    id: 'typescript',
    language: 'typescript',
    name: 'TypeScript',
    wasmFile: 'tree-sitter-typescript.wasm',
    parser: 'tree-sitter-typescript',
    extensions: ['.ts', '.mts', '.cts'],
    definitionQuery: TS_DEFINITIONS,
    importQuery: TS_IMPORTS,
    limitations: TYPESCRIPT_LIMITATIONS,
  },
  {
    id: 'tsx',
    language: 'typescript',
    name: 'TypeScript (TSX)',
    wasmFile: 'tree-sitter-tsx.wasm',
    parser: 'tree-sitter-tsx',
    extensions: ['.tsx'],
    definitionQuery: TS_DEFINITIONS,
    importQuery: TS_IMPORTS,
    limitations: TYPESCRIPT_LIMITATIONS,
  },
  {
    id: 'javascript',
    language: 'javascript',
    name: 'JavaScript',
    wasmFile: 'tree-sitter-javascript.wasm',
    parser: 'tree-sitter-javascript',
    extensions: ['.js', '.jsx', '.mjs', '.cjs'],
    definitionQuery: JAVASCRIPT_DEFINITIONS,
    importQuery: TS_IMPORTS,
    limitations: [
      'Syntax-level extraction only: type-aware resolution, call graphs and references are not analysed.',
      'CommonJS require() is recognised for literal strings; dynamic require() and computed specifiers are not resolved.',
      'Fields, local variables and macro-generated declarations are not extracted.',
    ],
  },
  {
    id: 'python',
    language: 'python',
    name: 'Python',
    wasmFile: 'tree-sitter-python.wasm',
    parser: 'tree-sitter-python',
    extensions: ['.py', '.pyi'],
    definitionQuery: PYTHON_DEFINITIONS,
    importQuery: PYTHON_IMPORTS,
    limitations: [
      'Syntax-level extraction only: type-aware resolution, call graphs and references are not analysed.',
      'Installed distributions and virtual environments are not inspected; unresolved absolute imports are labelled external.',
      'Module-level assignments and dynamically created attributes are not extracted.',
    ],
  },
  {
    id: 'go',
    language: 'go',
    name: 'Go',
    wasmFile: 'tree-sitter-go.wasm',
    parser: 'tree-sitter-go',
    extensions: ['.go'],
    definitionQuery: GO_DEFINITIONS,
    importQuery: GO_IMPORTS,
    limitations: [
      'Syntax-level extraction only: call graphs and references are not analysed.',
      'Imports resolve to the project module path when declared in go.mod; package directories map to a representative file.',
      'Build tags and generated files are not evaluated.',
    ],
  },
  {
    id: 'rust',
    language: 'rust',
    name: 'Rust',
    wasmFile: 'tree-sitter-rust.wasm',
    parser: 'tree-sitter-rust',
    extensions: ['.rs'],
    definitionQuery: RUST_DEFINITIONS,
    importQuery: RUST_IMPORTS,
    limitations: [
      'Syntax-level extraction only: call graphs and references are not analysed.',
      'crate/self/super module paths resolve within the source tree; Cargo dependencies are labelled external without inspection.',
      'Macro-generated items and cfg-gated code are not evaluated.',
    ],
  },
  {
    id: 'java',
    language: 'java',
    name: 'Java',
    wasmFile: 'tree-sitter-java.wasm',
    parser: 'tree-sitter-java',
    extensions: ['.java'],
    definitionQuery: JAVA_DEFINITIONS,
    importQuery: JAVA_IMPORTS,
    limitations: [
      'Syntax-level extraction only: call graphs and references are not analysed.',
      'Imports resolve to matching .java paths; classpath archives are not inspected.',
      'Fields, annotations, generated sources and wildcard imports are not fully analysed.',
    ],
  },
  {
    id: 'c',
    language: 'c',
    name: 'C',
    wasmFile: 'tree-sitter-c.wasm',
    parser: 'tree-sitter-c',
    extensions: ['.c', '.h'],
    definitionQuery: C_DEFINITIONS,
    importQuery: C_INCLUDES,
    limitations: [
      'Syntax-level extraction only: call graphs and references are not analysed.',
      'Quoted includes resolve against the file inventory; angle-bracket includes are labelled external.',
      'Preprocessor conditionals, macros, function prototypes and generated declarations are not fully evaluated.',
    ],
  },
  {
    id: 'cpp',
    language: 'cpp',
    name: 'C++',
    wasmFile: 'tree-sitter-cpp.wasm',
    parser: 'tree-sitter-cpp',
    extensions: ['.cc', '.cpp', '.cxx', '.hpp', '.hxx', '.hh'],
    definitionQuery: CPP_DEFINITIONS,
    importQuery: C_INCLUDES,
    limitations: [
      'Syntax-level extraction only: call graphs and references are not analysed.',
      'Quoted includes resolve against the file inventory; angle-bracket includes are labelled external.',
      'Templates, macros, namespaces used only in qualified names and preprocessor conditionals are not fully evaluated.',
    ],
  },
];

const GRAMMAR_BY_ID = new Map(GRAMMAR_SPECS.map((grammar) => [grammar.id, grammar]));

const GRAMMAR_BY_EXTENSION = new Map<string, GrammarSpec>();
for (const grammar of GRAMMAR_SPECS) {
  for (const extension of grammar.extensions) {
    GRAMMAR_BY_EXTENSION.set(extension, grammar);
  }
}

export function grammarById(id: GrammarId): GrammarSpec {
  const grammar = GRAMMAR_BY_ID.get(id);
  if (grammar === undefined) {
    throw new Error(`Unknown grammar '${id}'.`);
  }
  return grammar;
}

export function grammarForPath(filePath: string): GrammarSpec | null {
  return GRAMMAR_BY_EXTENSION.get(extname(filePath).toLowerCase()) ?? null;
}

export function grammarForLanguage(languageId: string): readonly GrammarSpec[] {
  return GRAMMAR_SPECS.filter((grammar) => grammar.language === languageId);
}

export function isParseableLanguage(languageId: string): boolean {
  return GRAMMAR_SPECS.some((grammar) => grammar.language === languageId);
}

export const LANGUAGES_WITH_SYNTAX_SUPPORT = new Set(
  GRAMMAR_SPECS.map((grammar) => grammar.language),
);
