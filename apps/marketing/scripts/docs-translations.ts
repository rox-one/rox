import fs from 'node:fs';
import path from 'node:path';
import {
  docsRoot,
  guideFiles,
  headings,
  parseGuide,
  readDoc,
  readTranslation,
  sourceHash,
} from './documentation';

/**
 * Lists guides whose Russian text is missing or no longer matches the English.
 *
 *   bun run check:docs-translations                    report, exit 1 when any
 *   bun run check:docs-translations --accept <slug>…   record as up to date
 */

/** Commands, configuration and addresses are the same in every language. */
function fixedParts(body: string, title: string) {
  return {
    headings: headings(parseGuide(body), title).map((node) => node.depth),
    code: [...body.matchAll(/^ *```[\s\S]*?^ *```/gm)].map(([block]) =>
      block.replace(/^ +/gm, '')
    ),
    links: [
      ...new Set(
        [...body.matchAll(/\]\(([^\s)]+)\)|\shref="([^"]+)"/g)].map(
          (match) => match[1] ?? match[2]
        )
      ),
    ].sort(),
    notices: [...body.matchAll(/<(Open|Soon) of="([^"]+)">/g)].map(
      ([, tag, item]) => `${tag} ${item}`
    ),
    keys: [...body.matchAll(/<kbd>(.*?)<\/kbd>/g)].map((match) => match[1])
      .length,
  };
}

export function translationProblems(
  english: string,
  russian: string,
  title: string
): string[] {
  const source = fixedParts(english, title);
  const target = fixedParts(russian, title);
  return (Object.keys(source) as (keyof typeof source)[])
    .filter(
      (part) => JSON.stringify(source[part]) !== JSON.stringify(target[part])
    )
    .map((part) => {
      const [before, after] = [source[part], target[part]];
      if (!Array.isArray(before) || !Array.isArray(after))
        return `${part}: ${before} in English, ${after} in Russian`;
      const missing = before.filter((item) => !after.includes(item as never));
      const extra = after.filter((item) => !before.includes(item as never));
      return `${part} differ (${before.length} in English, ${after.length} in Russian) missing: ${missing.join(' ')} extra: ${extra.join(' ')}`;
    });
}

if (import.meta.main) {
  const [flag, ...accepted] = process.argv.slice(2);
  if (flag === '--accept')
    for (const slug of accepted) {
      const translation = readTranslation(slug);
      if (!translation) throw new Error(`No translation: ru/${slug}.mdx`);
      const hash = sourceHash(path.join(docsRoot, `${slug}.mdx`));
      const text = fs.readFileSync(translation.filename, 'utf8');
      fs.writeFileSync(
        translation.filename,
        translation.source
          ? text.replace(/^source: .*$/m, `source: "${hash}"`)
          : text.replace(/^---\n/, `---\nsource: "${hash}"\n`)
      );
    }
  let failed = false;
  for (const filename of guideFiles()) {
    const slug = path.relative(docsRoot, filename).replace(/\.mdx$/, '');
    if (slug.startsWith('changelog/')) continue;
    const translation = readTranslation(slug);
    const { title, body } = readDoc(filename);
    const problems = translation
      ? translationProblems(body, translation.body, title)
      : ['not translated'];
    if (translation && translation.source !== sourceHash(filename))
      problems.push('the English changed after it was translated');
    if (!problems.length) continue;
    failed = true;
    console.log(`${slug}\n  ${problems.join('\n  ')}`);
  }
  if (failed) process.exit(1);
  console.log('Every guide has an up-to-date Russian text.');
}
