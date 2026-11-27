// Stage 12 Part E2: the grammar of every file of the code family.
//
// The table holds EVERY class (3) ending and EVERY class (3) whole name of the catalogue
// (packages/engine/src/intake/codeFormats.ts), exactly as the catalogue does: a file of the code
// family is read by the line reader, and these are the types that family holds. The value is the
// name of the grammar in refractor 5.0.0 that colours the type; a type refractor has no grammar
// for is drawn Plain (no colours), and the report lists them.
//
// The rule of the name against the ending (the plan's section 4, and the engine's own
// entryForFile): the ENDING decides first and the whole NAME second, and the whole name is
// matched WITHOUT REGARD TO CASE (the owner's answer of 2026-11-26, question 12.8).
//
// The colours never change a result: this table is in apps/web, never in packages/engine.

/** The name of a grammar in refractor 5.0.0. */
export type Grammar = string;

/** The grammars of the endings, in the catalogue's own order (group by group). */
export const BY_ENDING: Readonly<Record<string, Grammar | undefined>> = {
  // Group 1: Plain text and writing.
  log: 'log',
  out: undefined, // no grammar in refractor
  err: undefined, // no grammar in refractor
  diff: 'diff',
  patch: 'diff',
  rules: undefined, // no grammar in refractor
  // Group 3: Programming.
  js: 'javascript',
  ts: 'typescript',
  mts: 'typescript',
  mjs: 'javascript',
  cts: 'typescript',
  jsx: 'jsx',
  cjs: 'javascript',
  tsx: 'tsx',
  py: 'python',
  pyw: 'python',
  java: 'java',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  hh: 'cpp',
  hxx: 'cpp',
  cs: 'csharp',
  go: 'go',
  rs: 'rust',
  php: 'php',
  rb: 'ruby',
  swift: 'swift',
  kt: 'kotlin',
  kts: 'kotlin',
  dart: 'dart',
  r: 'r',
  jl: 'julia',
  scala: 'scala',
  lua: 'lua',
  pl: 'perl',
  pm: 'perl',
  m: 'objectivec',
  mm: 'objectivec',
  vb: 'visual-basic',
  fs: 'fsharp',
  fsi: 'fsharp',
  fsx: 'fsharp',
  ex: 'elixir',
  exs: 'elixir',
  erl: 'erlang',
  hrl: 'erlang',
  hs: 'haskell',
  lhs: 'haskell',
  clj: 'clojure',
  cljs: 'clojure',
  cljc: 'clojure',
  sol: 'solidity',
  move: undefined, // no grammar in refractor
  f: 'fortran',
  for: 'fortran',
  f90: 'fortran',
  f95: 'fortran',
  wat: 'wasm',
  asm: undefined, // no grammar in refractor
  s: undefined, // no grammar in refractor
  sql: 'sql',
  // Group 4: Web and markup.
  html: 'html',
  htm: 'html',
  xhtml: 'html',
  xml: 'xml',
  xsl: undefined, // no grammar in refractor
  xslt: undefined, // no grammar in refractor
  xsd: 'xml',
  css: 'css',
  scss: 'scss',
  sass: 'sass',
  less: 'less',
  vue: undefined, // no grammar in refractor
  svelte: undefined, // no grammar in refractor
  astro: undefined, // no grammar in refractor
  hbs: 'handlebars',
  handlebars: 'handlebars',
  ejs: 'ejs',
  twig: 'twig',
  liquid: 'liquid',
  j2: 'django',
  jinja: 'django',
  jinja2: 'django',
  // Group 5: Data, settings and API.
  json: 'json',
  jsonc: 'json',
  json5: 'json5',
  jsonl: 'json',
  ndjson: 'json',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'toml',
  ini: 'ini',
  cfg: 'ini',
  conf: 'ini',
  env: 'ini',
  properties: 'properties',
  graphql: 'graphql',
  gql: 'graphql',
  proto: 'protobuf',
  tf: 'hcl',
  tfvars: 'hcl',
  hcl: 'hcl',
  http: 'http',
  // Group 6: Shell and project files.
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  fish: undefined, // no grammar in refractor
  ps1: 'powershell',
  psm1: 'powershell',
  bat: 'batch',
  cmd: 'batch',
};

/** The grammars of the whole names, in the catalogue's own order. */
export const BY_NAME: Readonly<Record<string, Grammar | undefined>> = {
  dockerfile: 'dockerfile',
  makefile: 'makefile',
  '.gitignore': 'gitignore',
  '.gitattributes': 'git',
  '.editorconfig': 'editorconfig',
  '.dockerignore': 'ignore',
  '.npmrc': 'ini',
  '.eslintrc': 'json',
  '.prettierrc': 'json',
  '.env': 'ini',
  '.env.example': 'ini',
  'package.json': 'json',
  'pyproject.toml': 'toml',
  'cargo.toml': 'toml',
  'go.mod': 'go-module',
  'go.sum': undefined, // no grammar in refractor
  'package-lock.json': 'json',
  'yarn.lock': undefined, // no grammar in refractor
  'pnpm-lock.yaml': 'yaml',
  'cargo.lock': 'toml',
  'gemfile.lock': undefined, // no grammar in refractor
};

/**
 * The endings that are NOT of the code family: the class (1) and class (2) types, which the TXT
 * and the Markdown readers read. They are here so that the ENDING decides first, as the catalogue
 * says: a file named "Dockerfile.txt" is a .txt file, and the whole name never overrides an ending.
 */
export const OTHER_ENDINGS: readonly string[] = [
  'txt', 'text', 'rst', 'adoc', 'asciidoc', 'org', 'tex', 'bib', 'md', 'markdown', 'mdx',
];

/**
 * The grammar of a file, by the rule of the catalogue: the ENDING first, the whole NAME second
 * (matched without regard to case). A file of a type with no grammar is undefined, and is drawn
 * Plain.
 */
export function grammarOf(ending: string, name: string): Grammar | undefined {
  if (ending && Object.hasOwn(BY_ENDING, ending)) return BY_ENDING[ending];
  // An ending of ours that is not of the code family decides too: the name is not consulted.
  if (ending && OTHER_ENDINGS.includes(ending)) return undefined;
  return BY_NAME[name.toLowerCase()];
}

/** The types with no grammar in refractor: they are drawn Plain, and the report lists them. */
export function plainTypes(): string[] {
  const out: string[] = [];
  for (const [ending, grammar] of Object.entries(BY_ENDING)) if (!grammar) out.push(`.${ending}`);
  for (const [name, grammar] of Object.entries(BY_NAME)) if (!grammar) out.push(name);
  return out.sort();
}
