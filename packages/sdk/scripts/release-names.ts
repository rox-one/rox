import { posix } from 'node:path';

/**
 * The published package says Rox everywhere a person or a program reads a
 * name. The source keeps its older class and variable names, because code
 * mode, routines and upstream merges depend on them, so the names change only
 * in the release tree that `build-release.ts` writes.
 */

/**
 * Values the API defines. Renaming one would break requests, ids or responses.
 */
const API_VALUES = [
  // Request and response headers.
  String.raw`\b[xX]-[mM]acro-[\w-]*`,
  // The first part of a user id, `macro|user@example.com`.
  String.raw`\bmacro\|`,
  // An enum value or tag on its own in quotes.
  String.raw`(?<quote>['"\x60])macrod?\k<quote>`,
  // Tokens, servers and formats named in API descriptions.
  String.raw`\bmacrod?-[a-z][\w-]*`,
  String.raw`\b_meta\.macro\b`,
  // Fields, one credential kind, and how a pull request names a task.
  String.raw`\b(?:alreadyInMacro|addMacroCall|scoped_macro_api_jwt)\b`,
  String.raw`\bMACRO-`,
];

/** The programs in code-mode examples, as a function an SDK user can call. */
const EXAMPLE_PROGRAMS: [RegExp, string][] = [
  [/\bmain\(\{ ?macro ?\}: CodeContext\)/g, 'main(rox: Rox)'],
  [
    /\bmain\(\{ ?macro, execution ?\}: CodeContext\)/g,
    'main(rox: Rox, execution: CodeExecution)',
  ],
  // A routine's step really receives this field, so it is renamed on arrival.
  [/\bmain\(\{ ?macro\b(?!: rox)/g, 'main({ macro: rox'],
];

const NAME = new RegExp(
  `(?<kept>${[...API_VALUES, String.raw`\bmain\(\{ macro: rox\b`].join('|')})|macro|Macro|MACRO`,
  'g',
);

function renamed(name: string): string {
  if (name === name.toUpperCase()) return 'ROX';
  return name[0] === 'M' ? 'Rox' : 'rox';
}

export function toReleaseNames(text: string): string {
  const examples = EXAMPLE_PROGRAMS.reduce(
    (result, [pattern, program]) => result.replace(pattern, program),
    text,
  );
  return examples.replace(NAME, (match, ...rest) => {
    const groups = rest.at(-1) as { kept?: string };
    return groups.kept === undefined ? renamed(match) : match;
  });
}

/**
 * The entry exports one class under two names. Drop the alias, so that the
 * rename leaves a single `Rox`.
 */
export function withoutClassAlias(path: string, text: string): string {
  const removed = path.endsWith('.d.ts')
    ? [
        'export declare const Rox: typeof Macro;\n',
        'export type Rox<T extends RoxOpts = RoxOpts> = Macro<T>;\n',
      ]
    : ['var Rox = Macro;\n', '  Macro,\n'];
  return removed.reduce((result, line) => {
    const parts = result.split(line);
    if (parts.length !== 2) {
      throw new Error(`${path}: expected one ${JSON.stringify(line)}`);
    }
    return parts.join('');
  }, text);
}

const RELATIVE_IMPORT =
  /\b((?:from|import)\s*\(?\s*)(['"])(\.\.?(?:\/[^'"]*)?)\2/g;

/**
 * Name the file in every relative import of a declaration. TypeScript's
 * `nodenext` resolution finds nothing without it and types the import `any`.
 */
export function withFileImports(
  path: string,
  text: string,
  exists: (file: string) => boolean,
): string {
  return text.replace(RELATIVE_IMPORT, (match, lead, quote, target) => {
    if (target.endsWith('.js')) return match;
    const from = posix.join(posix.dirname(path), target);
    const file = [`${target}.js`, `${target}/index.js`].find((_, index) =>
      exists(index === 0 ? `${from}.d.ts` : `${from}/index.d.ts`),
    );
    if (!file) throw new Error(`${path}: ${target} is not in the release`);
    return `${lead}${quote}${file}${quote}`;
  });
}
