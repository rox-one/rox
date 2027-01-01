import { compactAge } from '@app/features/agents-view/core/format-age';
import { isMercuryLive } from '@app/features/theme/signals/themeSignals';
import { formatLocale, type TranslationKey, t } from '@app/lib/i18n';
import type { EntityData } from '@entity';
import { createMemo } from 'solid-js';
import { match } from 'ts-pattern';
import type { HomeListItem, HomeListState } from '../bento/types';
import { homeLedgerParts } from '../home-ledger-parts';
import type { HomeEntities } from '../queries/use-home-lists';
import { createListNews } from './list-news';

/** How many rows a list widget shows. */
export const LIST_ROWS = 6;

function entityAge(entity: EntityData): string | undefined {
  const time = entity.updatedAt ? new Date(entity.updatedAt).getTime() : 0;
  return compactAge(time || 0, Date.now(), formatLocale()) || undefined;
}

export const kindBadge = (entity: EntityData): string | undefined =>
  match(entity.type)
    .with('agent_session', () => t('home.badgeAgent'))
    .with('email', () => t('home.badgeEmail'))
    .with('crm_company', () => t('home.badgeCompany'))
    .with('crm_contact', () => t('home.badgeContact'))
    .with('calendar_event', () => t('home.badgeMeeting'))
    .with('call', () => t('home.badgeCall'))
    .otherwise(() => undefined);

/** Where the way to a whole section names it, as Mercury's titles do. */
export const wayTo = (name: TranslationKey) =>
  t(isMercuryLive() ? name : 'home.open');

export type RowText = {
  badge?: (entity: EntityData) => string | undefined;
  detail?: (entity: EntityData) => string | undefined;
  below?: (entity: EntityData) => HomeListItem['below'];
  /** The order Mercury lists them in. */
  ledgerOrder?: (entities: readonly EntityData[]) => readonly EntityData[];
  /** Tells a screen reader what finished; one list of a kind does. */
  announces?: boolean;
};

/** A list's first rows, each opening its entity. */
export function createRows(
  list: HomeEntities,
  limit: number,
  open: (entity: EntityData) => void,
  text: RowText = {}
): HomeListState {
  const ordered = () =>
    isMercuryLive() && text.ledgerOrder
      ? text.ledgerOrder(list.entities())
      : list.entities();
  const news = createListNews(list.entities);
  const items = createMemo<HomeListItem[]>(() =>
    ordered()
      .slice(0, limit)
      .map((entity) => ({
        id: entity.id,
        label: entity.name || t('home.untitled'),
        detail: (text.detail ?? entityAge)(entity),
        badge: text.badge?.(entity),
        below: text.below?.(entity),
        onClick: () => open(entity),
        ledger: {
          ...homeLedgerParts(entity, news().finished.has(entity.id)),
          kind: kindBadge(entity),
          arrived: news().arrived.has(entity.id),
        },
      }))
  );
  return {
    get status() {
      return list.status();
    },
    get items() {
      return items();
    },
    get stale() {
      return list.stale();
    },
    get checkedAt() {
      return list.checkedAt();
    },
    retry: list.retry,
    get announcement() {
      if (!text.announces || !isMercuryLive()) return undefined;
      const names = list
        .entities()
        .filter(({ id }) => news().finished.has(id))
        .map(({ name }) => name || t('home.untitled'));
      if (names.length === 0) return undefined;
      return t('home.sessionsFinished', {
        names: new Intl.ListFormat(formatLocale()).format(names),
      });
    },
  };
}
