/**
 * A browser that has picked English. The interface starts in Russian, but tests
 * name controls by their English source text. A test about another language
 * sets it itself. `stored` adds a suite's own saved choices.
 */
export function englishInterface(
  origin: string,
  stored: Readonly<Record<string, string>> = {}
) {
  const choices = { 'interface-language-v1': 'en', ...stored };
  return {
    cookies: [],
    origins: [
      {
        origin,
        localStorage: Object.entries(choices).map(([name, value]) => ({
          name,
          value,
        })),
      },
    ],
  };
}
