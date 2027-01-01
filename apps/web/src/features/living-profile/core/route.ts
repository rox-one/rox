import { match } from 'ts-pattern';

// The app's route table reads this file at startup: import nothing heavy here.

/** The twelve areas of a profile, in the order they stand around the twin. */
export const PROFILE_AREAS = [
  'work',
  'goals',
  'projects',
  'people',
  'rhythm',
  'voice',
  'decisions',
  'rules',
  'skills',
  'tools',
  'promises',
  'interests',
] as const;
export type ProfileArea = (typeof PROFILE_AREAS)[number];

/** What a profile learns from, in the order it is listed. */
export const PROFILE_SOURCES = [
  'tasks',
  'calendar',
  'documents',
  'agents',
  'github',
  'mail',
  'chats',
  'person',
] as const;
export type ProfileSource = (typeof PROFILE_SOURCES)[number];

/** A screen of the profile. */
export type ProfilePlace =
  | { kind: 'twin' }
  | { kind: 'sign' }
  | { kind: 'sources' }
  | { kind: 'area'; area: ProfileArea }
  | { kind: 'source'; source: ProfileSource }
  | { kind: 'fact'; id: string };

export const PROFILE_PATH = '/twin';

const find = <T extends string>(known: readonly T[], name?: string) =>
  known.find((value) => value === name);

/** The screen an address names, or nothing when it names none. */
export function profilePlace(
  section?: string,
  item?: string
): ProfilePlace | undefined {
  if (!section) return { kind: 'twin' };
  if (section === 'sign' && !item) return { kind: 'sign' };
  if (section === 'fact' && item) return { kind: 'fact', id: item };
  if (section === 'area') {
    const area = find(PROFILE_AREAS, item);
    return area && { kind: 'area', area };
  }
  if (section === 'sources') {
    if (!item) return { kind: 'sources' };
    const source = find(PROFILE_SOURCES, item);
    return source && { kind: 'source', source };
  }
  return undefined;
}

export function profilePath(place: ProfilePlace): string {
  const tail = match(place)
    .with({ kind: 'twin' }, () => '')
    .with({ kind: 'sign' }, () => '/sign')
    .with({ kind: 'sources' }, () => '/sources')
    .with({ kind: 'area' }, ({ area }) => `/area/${area}`)
    .with({ kind: 'source' }, ({ source }) => `/sources/${source}`)
    .with({ kind: 'fact' }, ({ id }) => `/fact/${encodeURIComponent(id)}`)
    .exhaustive();
  return `${PROFILE_PATH}${tail}`;
}
