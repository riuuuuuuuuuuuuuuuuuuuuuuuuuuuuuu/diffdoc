// Stage 12 Part C: the catalogue of the Text & Code family (the plan's section 4).
//
// Every ending and every whole name DiffDoc knows for this family is in exactly one
// place: the table below. It gives each one its class, the reader that reads it, the
// group it belongs to on the home page, and the name the site shows for it.
//
// The three classes of section 4:
//   (1) As it is today. The ending is already accepted by the front desk and read by
//       a reader that exists. No change to the reader and no change to the cards.
//   (2) A small change: recognised by its ending, read by a reader that already
//       exists (the TXT reader). The TXT reader is used only for the prose endings it
//       is right for; no ending is ever sent to it as a stop-gap.
//   (3) Its own reader: the line reader, which Part D builds. Until it exists, these
//       files are refused with today's message, word for word.
//
// The rule of the name against the ending (section 4): the front desk looks at the
// ENDING first and at the whole NAME second. A name is used only when the file has no
// ending, or an ending that is not in the table; a name never overrides an ending.
//
// The owner's decision of 2026-11-26 (question 12.8): a whole name is matched
// WITHOUT REGARD TO CASE, as the endings already are (`.RST` is `.rst`): `dockerfile`,
// `Dockerfile` and `DOCKERFILE` are one name. The ending still decides first.

import type { FileFormat } from '../model/file.ts';

/** The reader that reads a Text & Code file. */
export type CodeReader = 'txt' | 'md' | 'line';

/**
 * The format a reader's files are reported as (Stage 12 Part D). The line reader's
 * files are the code family: one block per line.
 */
export const FORMAT_OF_READER: Record<CodeReader, FileFormat> = { txt: 'txt', md: 'md', line: 'code' };

/** The class of an entry (section 4): (1) as it is today, (2) an existing reader, (3) its own reader. */
export type CodeClass = 1 | 2 | 3;

interface CodeFormatBase {
  /** The plan's own cell (section 4), e.g. `txt`, `*.rules`, `Dockerfile`. */
  readonly label: string;
  /** The class of the entry (section 4). */
  readonly cls: CodeClass;
  /** The reader that reads the file. */
  readonly reader: CodeReader;
  /** The home page's group (section 4), 1 to 6. */
  readonly group: number;
  /** The name the site shows for the format. */
  readonly displayName: string;
}

/** A file recognised by its ending, matched in lower case (detect.ts's extensionOf). */
export interface CodeEnding extends CodeFormatBase {
  readonly key: 'ending';
  /** The ending, without the dot, in lower case. */
  readonly ending: string;
}

/** A file recognised by its whole name, matched without regard to case (decision 12.8). */
export interface CodeName extends CodeFormatBase {
  readonly key: 'name';
  /** The whole name, as the table writes it. */
  readonly name: string;
}

/** A file recognised by a whole name that ends with a tail, e.g. `*.prompt.md`. */
export interface CodeSuffix extends CodeFormatBase {
  readonly key: 'suffix';
  /** The tail of the name, e.g. `.prompt.md`. */
  readonly suffix: string;
}

export type CodeFormat = CodeEnding | CodeName | CodeSuffix;

/** The home page's six groups (section 4). */
export const CODE_GROUPS = [
  { id: 1, name: 'Plain text and writing' },
  { id: 2, name: 'Markdown, prompts and instructions' },
  { id: 3, name: 'Programming' },
  { id: 4, name: 'Web and markup' },
  { id: 5, name: 'Data, settings and API' },
  { id: 6, name: 'Shell and project files' },
] as const;

/** An entry recognised by its ending. The ending is the label, except for `*.rules`. */
const E = (label: string, cls: CodeClass, reader: CodeReader, group: number, displayName: string): CodeEnding =>
  ({ key: 'ending', label, ending: label, cls, reader, group, displayName });

/** An entry recognised by its whole name. */
const N = (name: string, cls: CodeClass, reader: CodeReader, group: number, displayName: string): CodeName =>
  ({ key: 'name', label: name, name, cls, reader, group, displayName });

/** An entry recognised by a whole name that ends with a tail. */
const S = (label: string, suffix: string, cls: CodeClass, reader: CodeReader, group: number, displayName: string): CodeSuffix =>
  ({ key: 'suffix', label, suffix, cls, reader, group, displayName });

/**
 * Every ending and every whole name of section 4, each exactly once.
 *
 * The display name is the plan's own note where the note names a language or a format
 * (the Programming group, "LaTeX", "AsciiDoc", "Terraform", ...), and the ending in
 * upper case where the note names none (the site's own way of naming a format: TXT,
 * MD, PNG). A whole name is its own display name. The two common-module endings are
 * "CommonJS" (the plan's wording slip of 2026-11-26).
 */
export const CODE_FORMATS: readonly CodeFormat[] = [
  // Group 1: Plain text and writing.
  E('txt', 1, 'txt', 1, 'TXT'),
  E('text', 2, 'txt', 1, 'TXT'),
  E('log', 3, 'line', 1, 'LOG'),
  E('out', 3, 'line', 1, 'OUT'),
  E('err', 3, 'line', 1, 'ERR'),
  E('rst', 2, 'txt', 1, 'reStructuredText'),
  E('adoc', 2, 'txt', 1, 'AsciiDoc'),
  E('asciidoc', 2, 'txt', 1, 'AsciiDoc'),
  E('org', 2, 'txt', 1, 'Org mode'),
  E('tex', 2, 'txt', 1, 'LaTeX'),
  E('bib', 2, 'txt', 1, 'BibTeX'),
  E('diff', 3, 'line', 1, 'DIFF'),
  E('patch', 3, 'line', 1, 'PATCH'),

  // Group 2: Markdown, prompts and instructions.
  E('md', 1, 'md', 2, 'MD'),
  E('markdown', 1, 'md', 2, 'MD'),
  E('mdx', 2, 'txt', 2, 'MDX'),
  N('CLAUDE.md', 1, 'md', 2, 'CLAUDE.md'),
  N('AGENTS.md', 1, 'md', 2, 'AGENTS.md'),
  N('GEMINI.md', 1, 'md', 2, 'GEMINI.md'),
  N('README.md', 1, 'md', 2, 'README.md'),
  N('CONTRIBUTING.md', 1, 'md', 2, 'CONTRIBUTING.md'),
  S('*.prompt.md', '.prompt.md', 1, 'md', 2, '*.prompt.md'),
  S('*.instructions.md', '.instructions.md', 1, 'md', 2, '*.instructions.md'),
  N('.cursorrules', 2, 'txt', 2, '.cursorrules'),
  // `*.rules` is recognised by its ending `.rules`, not by a whole name: the ending is
  // the rule, and the file before it can be any name.
  { key: 'ending', label: '*.rules', ending: 'rules', cls: 3, reader: 'line', group: 2, displayName: '*.rules' },

  // Group 3: Programming. All of them are (3): the line reader.
  E('js', 3, 'line', 3, 'JavaScript'),
  E('ts', 3, 'line', 3, 'TypeScript'),
  E('mts', 3, 'line', 3, 'TypeScript (ES modules)'),
  E('mjs', 3, 'line', 3, 'JavaScript (ES modules)'),
  E('cts', 3, 'line', 3, 'TypeScript (CommonJS)'),
  E('jsx', 3, 'line', 3, 'JavaScript with JSX'),
  E('cjs', 3, 'line', 3, 'JavaScript (CommonJS)'),
  E('tsx', 3, 'line', 3, 'TypeScript with JSX'),
  E('py', 3, 'line', 3, 'Python'),
  E('pyw', 3, 'line', 3, 'Python (Windows)'),
  E('java', 3, 'line', 3, 'Java'),
  E('c', 3, 'line', 3, 'C'),
  E('h', 3, 'line', 3, 'C header'),
  E('cpp', 3, 'line', 3, 'C++'),
  E('cc', 3, 'line', 3, 'C++'),
  E('cxx', 3, 'line', 3, 'C++'),
  E('hpp', 3, 'line', 3, 'C++ header'),
  E('hh', 3, 'line', 3, 'C++ header'),
  E('hxx', 3, 'line', 3, 'C++ header'),
  E('cs', 3, 'line', 3, 'C#'),
  E('go', 3, 'line', 3, 'Go'),
  E('rs', 3, 'line', 3, 'Rust'),
  E('php', 3, 'line', 3, 'PHP'),
  E('rb', 3, 'line', 3, 'Ruby'),
  E('swift', 3, 'line', 3, 'Swift'),
  E('kt', 3, 'line', 3, 'Kotlin'),
  E('kts', 3, 'line', 3, 'Kotlin script'),
  E('dart', 3, 'line', 3, 'Dart'),
  E('r', 3, 'line', 3, 'R'),
  E('jl', 3, 'line', 3, 'Julia'),
  E('scala', 3, 'line', 3, 'Scala'),
  E('lua', 3, 'line', 3, 'Lua'),
  E('pl', 3, 'line', 3, 'Perl'),
  E('pm', 3, 'line', 3, 'Perl module'),
  E('m', 3, 'line', 3, 'Objective-C'),
  E('mm', 3, 'line', 3, 'Objective-C++'),
  E('vb', 3, 'line', 3, 'Visual Basic'),
  E('fs', 3, 'line', 3, 'F#'),
  E('fsi', 3, 'line', 3, 'F# signature file'),
  E('fsx', 3, 'line', 3, 'F# script'),
  E('ex', 3, 'line', 3, 'Elixir'),
  E('exs', 3, 'line', 3, 'Elixir script'),
  E('erl', 3, 'line', 3, 'Erlang'),
  E('hrl', 3, 'line', 3, 'Erlang header'),
  E('hs', 3, 'line', 3, 'Haskell'),
  E('lhs', 3, 'line', 3, 'Literate Haskell'),
  E('clj', 3, 'line', 3, 'Clojure'),
  E('cljs', 3, 'line', 3, 'ClojureScript'),
  E('cljc', 3, 'line', 3, 'Clojure (shared by Clojure and ClojureScript)'),
  E('sol', 3, 'line', 3, 'Solidity'),
  E('move', 3, 'line', 3, 'Move'),
  E('f', 3, 'line', 3, 'Fortran'),
  E('for', 3, 'line', 3, 'Fortran (fixed form)'),
  E('f90', 3, 'line', 3, 'Fortran'),
  E('f95', 3, 'line', 3, 'Fortran'),
  E('wat', 3, 'line', 3, 'WebAssembly text'),
  E('asm', 3, 'line', 3, 'Assembly'),
  E('s', 3, 'line', 3, 'Assembly'),
  E('sql', 3, 'line', 3, 'SQL'),

  // Group 4: Web and markup. All of them are (3): the line reader.
  E('html', 3, 'line', 4, 'HTML'),
  E('htm', 3, 'line', 4, 'HTML'),
  E('xhtml', 3, 'line', 4, 'XHTML'),
  E('xml', 3, 'line', 4, 'XML'),
  E('xsl', 3, 'line', 4, 'XSL'),
  E('xslt', 3, 'line', 4, 'XSLT'),
  E('xsd', 3, 'line', 4, 'XSD'),
  E('css', 3, 'line', 4, 'CSS'),
  E('scss', 3, 'line', 4, 'SCSS'),
  E('sass', 3, 'line', 4, 'Sass'),
  E('less', 3, 'line', 4, 'Less'),
  E('vue', 3, 'line', 4, 'Vue'),
  E('svelte', 3, 'line', 4, 'Svelte'),
  E('astro', 3, 'line', 4, 'Astro'),
  E('hbs', 3, 'line', 4, 'Handlebars'),
  E('handlebars', 3, 'line', 4, 'Handlebars'),
  E('ejs', 3, 'line', 4, 'EJS'),
  E('twig', 3, 'line', 4, 'Twig'),
  E('liquid', 3, 'line', 4, 'Liquid'),
  E('j2', 3, 'line', 4, 'Jinja'),
  E('jinja', 3, 'line', 4, 'Jinja'),
  E('jinja2', 3, 'line', 4, 'Jinja'),

  // Group 5: Data, settings and API. All of them are (3): the line reader.
  E('json', 3, 'line', 5, 'JSON'),
  E('jsonc', 3, 'line', 5, 'JSONC'),
  E('json5', 3, 'line', 5, 'JSON5'),
  E('jsonl', 3, 'line', 5, 'JSONL'),
  E('ndjson', 3, 'line', 5, 'NDJSON'),
  E('yaml', 3, 'line', 5, 'YAML'),
  E('yml', 3, 'line', 5, 'YAML'),
  E('toml', 3, 'line', 5, 'TOML'),
  E('ini', 3, 'line', 5, 'INI'),
  E('cfg', 3, 'line', 5, 'CFG'),
  E('conf', 3, 'line', 5, 'CONF'),
  E('env', 3, 'line', 5, 'ENV'),
  E('properties', 3, 'line', 5, 'Java properties'),
  E('graphql', 3, 'line', 5, 'GraphQL'),
  E('gql', 3, 'line', 5, 'GraphQL'),
  E('proto', 3, 'line', 5, 'Protocol Buffers'),
  E('tf', 3, 'line', 5, 'Terraform'),
  E('tfvars', 3, 'line', 5, 'Terraform variables'),
  E('hcl', 3, 'line', 5, 'HCL'),
  E('http', 3, 'line', 5, 'HTTP'),

  // Group 6: Shell and project files.
  E('sh', 3, 'line', 6, 'Shell'),
  E('bash', 3, 'line', 6, 'Bash'),
  E('zsh', 3, 'line', 6, 'Zsh'),
  E('fish', 3, 'line', 6, 'fish'),
  E('ps1', 3, 'line', 6, 'PowerShell'),
  E('psm1', 3, 'line', 6, 'PowerShell module'),
  E('bat', 3, 'line', 6, 'Windows batch file'),
  E('cmd', 3, 'line', 6, 'Windows command script'),
  N('Dockerfile', 3, 'line', 6, 'Dockerfile'),
  N('Makefile', 3, 'line', 6, 'Makefile'),
  // Its ending is `.txt`, so the TXT reader reads it; the name never overrides an ending.
  N('CMakeLists.txt', 1, 'txt', 6, 'CMakeLists.txt'),
  N('.gitignore', 3, 'line', 6, '.gitignore'),
  N('.gitattributes', 3, 'line', 6, '.gitattributes'),
  N('.editorconfig', 3, 'line', 6, '.editorconfig'),
  N('.dockerignore', 3, 'line', 6, '.dockerignore'),
  N('.npmrc', 3, 'line', 6, '.npmrc'),
  N('.eslintrc', 3, 'line', 6, '.eslintrc'),
  N('.prettierrc', 3, 'line', 6, '.prettierrc'),
  N('.env', 3, 'line', 6, '.env'),
  N('.env.example', 3, 'line', 6, '.env.example'),
  N('package.json', 3, 'line', 6, 'package.json'),
  N('pyproject.toml', 3, 'line', 6, 'pyproject.toml'),
  N('Cargo.toml', 3, 'line', 6, 'Cargo.toml'),
  N('go.mod', 3, 'line', 6, 'go.mod'),
  N('go.sum', 3, 'line', 6, 'go.sum'),
  N('package-lock.json', 3, 'line', 6, 'package-lock.json'),
  N('yarn.lock', 3, 'line', 6, 'yarn.lock'),
  N('pnpm-lock.yaml', 3, 'line', 6, 'pnpm-lock.yaml'),
  N('Cargo.lock', 3, 'line', 6, 'Cargo.lock'),
  N('Gemfile.lock', 3, 'line', 6, 'Gemfile.lock'),
];

function index(formats: readonly CodeFormat[]) {
  const endings = new Map<string, CodeEnding>();
  // The names are keyed by their lower-case form: a whole name is matched without
  // regard to case (the owner's decision of 2026-11-26, question 12.8).
  const names = new Map<string, CodeName>();
  const suffixes: CodeSuffix[] = [];
  for (const entry of formats) {
    if (entry.key === 'ending') endings.set(entry.ending, entry);
    else if (entry.key === 'name') names.set(entry.name.toLowerCase(), entry);
    else suffixes.push(entry);
  }
  return { endings, names, suffixes };
}

const INDEX = index(CODE_FORMATS);

/** The entry of a file's ending, if the ending is one of ours. The endings are in lower case. */
export function entryByEnding(ending: string): CodeEnding | undefined {
  return INDEX.endings.get(ending);
}

/**
 * The entry of a file's whole name, if the whole name is one of ours. The names are
 * matched without regard to case (the owner's decision of 2026-11-26, question 12.8).
 */
export function entryByName(name: string): CodeName | undefined {
  return INDEX.names.get(name.toLowerCase());
}

/**
 * The entry of a file, by the rule of section 4: the ENDING first, the whole NAME
 * second. A name is used only when the file has no ending, or an ending that is not
 * in the table; a name never overrides an ending. The name is matched without regard
 * to case (question 12.8).
 */
export function entryForFile(name: string, ending: string): CodeFormat | undefined {
  const byEnding = INDEX.endings.get(ending);
  if (byEnding) return byEnding;
  const byName = entryByName(name);
  if (byName) return byName;
  const lower = name.toLowerCase();
  return INDEX.suffixes.find((entry) => lower.endsWith(entry.suffix.toLowerCase()));
}

/**
 * The pairing rule, the owner's answer of 2026-11-24, question 12.1, word for word:
 *
 *   ANY two Text & Code files may be compared (.txt with .py, .md with .js). RULE:
 *   when both files use the same reader, that reader is used; when the two files
 *   would use DIFFERENT readers (for example .txt = the TXT reader and .py = the
 *   line reader, or .md = the Markdown reader and .txt), BOTH files are read by the
 *   line reader.
 *
 * This is the one function that holds the rule: it takes the two files' readers and
 * gives the reader of the pair.
 */
export function pairReader(a: CodeReader, b: CodeReader): CodeReader {
  return a === b ? a : 'line';
}

/**
 * Whether a file is a plain text file (Stage 12 Part H, the owner's answer of 2026-11-30, 12.18).
 *
 * **The ending decides**, exactly as the front desk's lookup decides (the ending first, then
 * the whole name, then the suffix): a file whose ending is 'txt' is the catalogue's 'txt' entry
 * and is read by the TXT reader, whatever its whole name is — **CMakeLists.txt is a .txt file**.
 *
 * Only such a file is compared up to LIMITS.textBytes (10 MB). Every other file of the Text &
 * Code family is held to LIMITS.codeBytes (1 MB): the other endings the TXT reader reads
 * (.text, .rst, .adoc, .asciidoc, .org, .tex, .bib, .mdx), the whole name .cursorrules (which has
 * no ending), the Markdown files and every code file. The reader does not change: a .rst file is
 * still read by the TXT reader.
 */
export function isPlainTxt(name: string, ending: string): boolean {
  const entry = entryForFile(name, ending);
  if (!entry || entry.key !== 'ending') return false;
  return entry.ending === 'txt';
}
