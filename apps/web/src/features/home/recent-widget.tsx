import type { EntityData } from '@entity';
import {
  QUICK_ACCESS_FEED_OPTIONS,
  type SoupItemsQueryOptions,
} from '@queries/soup/items';
import type { SoupInitialInput } from '@service-storage/graphql/generated/graphql';
import {
  type HomeWidgetAction,
  HomeWidgetFrame,
  HomeWidgetList,
} from './bento/HomeWidgetFrame';
import type { HomeWidgetId } from './bento/types';
import { useHomeSurface, useWidgetState } from './context/home-surface-context';
import { useHomeNavigation } from './home-navigation';
import { createRows, LIST_ROWS, type RowText } from './primitives/list-rows';
import { useHomeEntities } from './queries/use-home-lists';

/** A widget listing the latest entities of its kinds. */
export function RecentWidget(props: {
  id: HomeWidgetId;
  input: SoupInitialInput;
  belongs: (entity: EntityData) => boolean;
  options?: SoupItemsQueryOptions;
  text?: RowText;
  note?: string;
  empty: string;
  emptyAction?: HomeWidgetAction;
  actions: readonly HomeWidgetAction[];
}) {
  const navigation = useHomeNavigation();
  const list = useHomeEntities(
    () => props.input,
    () => props.belongs,
    () => props.options ?? QUICK_ACCESS_FEED_OPTIONS
  );
  const surface = useHomeSurface();
  const open = (entity: EntityData) => {
    surface.count(props.id, 'open_item');
    navigation.openEntity(entity);
  };
  const rows = createRows(list, LIST_ROWS, open, props.text);
  useWidgetState(props.id, () => {
    if (rows.status !== 'ready')
      return rows.status === 'error' ? 'error' : undefined;
    return rows.items.length > 0 ? 'ready' : 'empty';
  });
  return (
    <HomeWidgetFrame
      id={props.id}
      note={props.note}
      checkedAt={rows.checkedAt}
      actions={props.actions}
    >
      <HomeWidgetList
        state={rows}
        empty={props.empty}
        emptyAction={props.emptyAction}
      />
    </HomeWidgetFrame>
  );
}
