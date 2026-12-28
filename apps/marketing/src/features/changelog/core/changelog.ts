/** The badge of an entry, in the order entries are listed inside an area. */
export const CHANGE_KINDS = ['new', 'improved', 'fixed'] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

export const KIND_LABELS: Record<ChangeKind, string> = {
  new: 'Новое',
  improved: 'Улучшено',
  fixed: 'Исправлено',
};

/**
 * Parts of the product, in the order a date lists them. Readers can filter by
 * them, and notes may use no other names.
 */
export const CHANGE_AREAS = [
  'Главная',
  'Почта',
  'Чат',
  'Документы',
  'Задачи',
  'Календарь',
  'Звонки',
  'CRM',
  'Диск',
  'База знаний',
  'Агенты',
  'Навыки и расширения',
  'Поиск',
  'Лента',
  'Подключения',
  'Настройки',
  'Навигация',
] as const;
export type ChangeArea = (typeof CHANGE_AREAS)[number];

export interface ChangeEntry {
  kind: ChangeKind;
  areas: ChangeArea[];
  title: string;
  text: string;
  /** The issue that asked for the change, when there is one. */
  issue?: number;
  /** The merged pull request the entry comes from. */
  pull: number;
}

export interface DayEntry
  extends Pick<ChangeEntry, 'kind' | 'areas' | 'title' | 'text'> {
  /** Where to read more: what the link shows, and a path inside the repository. */
  link: { label: string; path: string };
}

/** One date on the page, whatever its entries were collected from. */
export interface ChangelogDay {
  /** A link target that stays the same when later days are added. */
  id: string;
  /** YYYY-MM-DD */
  date: string;
  entries: DayEntry[];
}

export interface ChangelogRelease {
  /** The commit the live app reported when the release was first seen. */
  sha: string;
  /** Build day in Moscow time, YYYY-MM-DD. */
  date: string;
  /** Every pull request this release brought, listed on the page or not. */
  pulls: number[];
  entries: ChangeEntry[];
}

export interface Changelog {
  repository: string;
  /** Pull requests already contained in this commit are not listed. */
  since: string;
  /** Newest first. */
  releases: ChangelogRelease[];
}

export interface ChangeFilter {
  kind?: ChangeKind;
  area?: ChangeArea;
}

export const matches = (entry: DayEntry, filter: ChangeFilter): boolean =>
  (!filter.kind || entry.kind === filter.kind) &&
  (!filter.area || entry.areas.includes(filter.area));

export interface AreaGroup {
  area: ChangeArea;
  kinds: { kind: ChangeKind; entries: DayEntry[] }[];
}

/**
 * The entries of one day, by area and then by kind. An entry with several areas
 * is listed once, under the first of them or under the one the reader chose.
 */
export function groupEntries(
  entries: DayEntry[],
  chosen?: ChangeArea
): AreaGroup[] {
  return CHANGE_AREAS.flatMap((area) => {
    const own = entries.filter((entry) => (chosen ?? entry.areas[0]) === area);
    if (own.length === 0) return [];
    const kinds = CHANGE_KINDS.map((kind) => ({
      kind,
      entries: own.filter((entry) => entry.kind === kind),
    })).filter((group) => group.entries.length > 0);
    return [{ area, kinds }];
  });
}

/** Reads the filter from the page address; unknown values are ignored. */
export function parseFilter(search: string): ChangeFilter {
  const params = new URLSearchParams(search);
  return {
    kind: CHANGE_KINDS.find((kind) => kind === params.get('type')),
    area: CHANGE_AREAS.find((area) => area === params.get('area')),
  };
}

const PLURAL = new Intl.PluralRules('ru');

/** «1 изменение», «3 изменения», «12 изменений». */
export function countChanges(count: number): string {
  const forms: Partial<Record<Intl.LDMLPluralRule, string>> = {
    one: 'изменение',
    few: 'изменения',
  };
  return `${count} ${forms[PLURAL.select(count)] ?? 'изменений'}`;
}

const DAY = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** «28 декабря 2026» for a YYYY-MM-DD day. */
export function formatDay(day: string): string {
  return DAY.format(new Date(`${day}T00:00:00Z`)).replace(/\s*г\.$/, '');
}

export const releaseDay = (release: ChangelogRelease): ChangelogDay => ({
  id: `${release.date}-${release.sha.slice(0, 7)}`,
  date: release.date,
  entries: release.entries.map(({ issue, pull, ...entry }) => ({
    ...entry,
    link: issue
      ? { label: `#${issue}`, path: `issues/${issue}` }
      : { label: `#${pull}`, path: `pull/${pull}` },
  })),
});
