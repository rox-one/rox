import type { EntityData } from '@entity';
import { type Accessor, createMemo } from 'solid-js';
import {
  type SessionStanding,
  sessionStanding,
} from '../core/session-standing';

/** More rows than this at once are a refresh, not news about each of them. */
const MAX_ARRIVALS = 2;

type Known = ReadonlyMap<string, SessionStanding | undefined>;

export type ListNews = {
  /** Rows that were added since the list was last shown. */
  arrived: ReadonlySet<string>;
  /** Sessions that were running then and are finished now. */
  finished: ReadonlySet<string>;
};

const NO_NEWS: ListNews = { arrived: new Set(), finished: new Set() };

export function compareLists(
  before: Known | undefined,
  entities: readonly EntityData[]
): { known: Known; news: ListNews } {
  const known: Known = new Map(
    entities.map((entity) => [entity.id, sessionStanding(entity)])
  );
  if (!before || before.size === 0) return { known, news: NO_NEWS };
  const arrived = entities.filter(({ id }) => !before.has(id));
  const finished = entities.filter(
    ({ id }) => before.get(id) === 'working' && known.get(id) === 'finished'
  );
  return {
    known,
    news: {
      arrived: new Set(
        arrived.length > MAX_ARRIVALS ? [] : arrived.map(({ id }) => id)
      ),
      finished: new Set(finished.map(({ id }) => id)),
    },
  };
}

/** What changed in a list between two of its states on this screen. */
export function createListNews(
  entities: Accessor<readonly EntityData[]>
): Accessor<ListNews> {
  const compared = createMemo<ReturnType<typeof compareLists>>((previous) =>
    compareLists(previous?.known, entities())
  );
  return () => compared().news;
}
