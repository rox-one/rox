import { type TranslationKey, t } from '@app/lib/i18n';
import messages from '@app/lib/i18n/locales/en/spreadsheet-messages';

type MessageName = keyof typeof messages;
type Pattern = { key: MessageName; expression: RegExp; literal: number };

/** Placeholders that hold a number the interface formats. */
const NUMBERS = new Set([
  'column',
  'columns',
  'count',
  'length',
  'limit',
  'row',
  'rows',
  'seconds',
  'size',
  'total',
]);
const NUMBER = /^\d{1,3}(?:,\d{3})+$|^\d+(?:\.\d+)?$/;

const exact = new Map<string, MessageName>();
const patterns: Pattern[] = [];
for (const key of Object.keys(messages) as MessageName[]) {
  const message: string | Record<string, string> = messages[key];
  const forms =
    typeof message === 'string' ? [message] : Object.values(message);
  for (const form of forms) {
    const parts = form.split(/\{\{(\w+)\}\}/);
    if (parts.length === 1) {
      exact.set(form, key);
      continue;
    }
    patterns.push({
      key,
      literal: parts.filter((_, index) => index % 2 === 0).join('').length,
      expression: new RegExp(
        `^${parts
          .map((part, index) =>
            index % 2
              ? `(?<${part}>.+?)`
              : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          )
          .join('')}$`,
        's'
      ),
    });
  }
}
// The wording that fixes the most text wins over one that merely fits.
patterns.sort((left, right) => right.literal - left.literal);

function shown(message: string): string {
  const key = exact.get(message);
  if (key) return translate(key, {});
  for (const pattern of patterns) {
    const values = pattern.expression.exec(message)?.groups;
    if (values) return translate(pattern.key, values);
  }
  return message;
}

function translate(key: MessageName, values: Record<string, string>): string {
  const params = Object.fromEntries(
    Object.entries(values).map(([name, value]) => [
      name,
      NUMBERS.has(name) && NUMBER.test(value)
        ? Number(value.replaceAll(',', ''))
        : value,
    ])
  );
  const name: TranslationKey = `spreadsheetMessages.${key}`;
  return t(name, { count: 0, ...params });
}

/**
 * A message of the spreadsheet engine in the interface language.
 *
 * The spreadsheet package and the calculation and import workers also run on
 * the server and off the main thread, where there is no interface language, so
 * they report in English. This finds the message's translation as it is shown.
 * Text it doesn't know, such as a validation rule's own message, stays as is.
 */
export function shownMessage(message: string): string {
  // Notices joined into one. Split first: a pattern could span two of them.
  return message.split(' · ').map(shown).join(' · ');
}
