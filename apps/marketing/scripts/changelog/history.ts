import fs from 'node:fs';
import path from 'node:path';
import commits from '../../changelog/history-commits.json';
import { parseHistoryFile } from './notes';

const root = path.resolve(import.meta.dirname, '../..');
export const HISTORY = path.join(root, 'changelog/history.md');
export const HISTORY_DATA = path.join(root, 'src/features/changelog/data');

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/**
 * One file per month, because the page loads them one by one, and the areas of
 * all of them, which the filter offers from the start.
 */
export function historyFiles(source: string): Map<string, string> {
  const days = parseHistoryFile(source, commits);
  const months = Map.groupBy(days, (day) => day.date.slice(0, 7));
  const areas = new Set(
    days.flatMap((day) => day.entries.flatMap((entry) => entry.areas))
  );
  return new Map([
    ['history-areas.json', json([...areas].sort())],
    ...[...months].map(
      ([month, list]) => [`history/${month}.json`, json(list)] as const
    ),
  ]);
}

export function writeHistory(): void {
  for (const [name, text] of historyFiles(fs.readFileSync(HISTORY, 'utf8')))
    fs.writeFileSync(path.join(HISTORY_DATA, name), text);
}
