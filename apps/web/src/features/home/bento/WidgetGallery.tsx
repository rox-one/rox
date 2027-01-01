import { type TranslationKey, t } from '@app/lib/i18n';
import ChartIcon from '@icon/system/regular/chart-bar.svg';
import CheckIcon from '@icon/system/regular/check.svg';
import MagnifyingGlassIcon from '@icon/system/regular/magnifying-glass.svg';
import PlusIcon from '@icon/system/regular/plus.svg';
import PuzzlePieceIcon from '@icon/system/regular/puzzle-piece.svg';
import XIcon from '@icon/system/regular/x.svg';
import { Button, cn, InputGroup } from '@ui';
import {
  type Component,
  createMemo,
  createSignal,
  For,
  type JSX,
  Show,
} from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { NEW_CHART } from './chart-widget';
import {
  HOME_WIDGET_CATALOG,
  type HomeWidgetColor,
  type HomeWidgetGroup,
  type HomeWidgetPicture,
} from './home-widget-catalog';
import type { HomePlugin } from './plugin-widget';
import type { HomeWidgetKey } from './types';
import { WidgetPicture } from './WidgetPicture';

type GalleryGroup = HomeWidgetGroup | 'plugins';

type GalleryItem = {
  id: HomeWidgetKey;
  title: string;
  /** Who made the widget. */
  source: string;
  /** What is searched besides the name. */
  about: string;
  icon: Component<JSX.SvgSVGAttributes<SVGSVGElement>>;
  color: HomeWidgetColor;
  picture: HomeWidgetPicture;
  groups: readonly GalleryGroup[];
};

const GROUPS = [
  { id: 'all', name: 'home.galleryAll' },
  { id: 'work', name: 'home.galleryWork' },
  { id: 'agents', name: 'home.galleryAgents' },
  { id: 'code', name: 'home.galleryCode' },
  { id: 'plugins', name: 'home.galleryPlugins' },
  { id: 'rox', name: 'home.galleryRox' },
] as const satisfies readonly {
  id: GalleryGroup | 'all';
  name: TranslationKey;
}[];

const pluginItem = (plugin: HomePlugin): GalleryItem => ({
  ...plugin,
  about: '',
  color: 'cyan',
  picture: 'page',
  groups: ['plugins'],
});

/** Each press makes one more chart, so it is never on Home already. */
const chartItem = (): GalleryItem => ({
  id: NEW_CHART,
  title: t('home.chartTitle'),
  source: t('home.chartSource'),
  about: t('home.chartHelp'),
  icon: ChartIcon,
  color: 'blue',
  picture: 'bars',
  groups: ['work'],
});

const appItems = (): GalleryItem[] =>
  HOME_WIDGET_CATALOG.map((meta) => ({
    ...meta,
    title: t(meta.title),
    source: 'Rox',
    about: t(meta.hint),
  }));

function GalleryCard(props: {
  item: GalleryItem;
  shown: boolean;
  onPress: () => void;
  onDrag: (dragged: boolean) => void;
}) {
  return (
    <li
      draggable={!props.shown}
      onDragStart={(event) => {
        props.onDrag(true);
        if (!event.dataTransfer) return;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', props.item.id);
      }}
      onDragEnd={() => props.onDrag(false)}
      data-testid={`gallery-${props.item.id}`}
      class={cn('flex min-w-0 flex-col gap-2', !props.shown && 'cursor-grab')}
    >
      <WidgetPicture picture={props.item.picture} color={props.item.color} />
      <div class="flex items-start gap-2">
        <Dynamic
          component={props.item.icon}
          class="mt-0.5 size-4 shrink-0 text-ink-muted"
          aria-hidden="true"
        />
        <div class="min-w-0 flex-1">
          <p class="text-sm text-ink wrap-break-word">{props.item.title}</p>
          <p class="text-xs text-ink-muted wrap-break-word">
            {props.shown ? t('home.galleryShown') : props.item.source}
          </p>
        </div>
        <Button
          variant={props.shown ? 'ghost' : 'secondary'}
          size="icon-sm"
          aria-pressed={props.shown}
          aria-label={t('home.galleryShow', { title: props.item.title })}
          onClick={() => props.onPress()}
        >
          <Show when={props.shown} fallback={<PlusIcon class="size-4" />}>
            <CheckIcon class="size-4" />
          </Show>
        </Button>
      </div>
    </li>
  );
}

/** Every widget Home can show, to press or to drag onto it. */
export function WidgetGallery(props: {
  shown: readonly HomeWidgetKey[];
  plugins: readonly HomePlugin[];
  /** Whether charts of databases can be made. */
  charts: boolean;
  onAdd: (id: HomeWidgetKey) => void;
  onHide: (id: HomeWidgetKey) => void;
  /** A widget is being dragged out of the gallery; `undefined` once it isn't. */
  onDrag: (id: HomeWidgetKey | undefined) => void;
  onClose: () => void;
  onOpenPlugins?: () => void;
}) {
  const [query, setQuery] = createSignal('');
  const [group, setGroup] = createSignal<GalleryGroup | 'all'>('all');
  const items = createMemo(() => [
    ...(props.charts ? [chartItem()] : []),
    ...appItems(),
    ...props.plugins.map(pluginItem),
  ]);
  const found = createMemo(() => {
    const wanted = query().trim().toLocaleLowerCase();
    const chosen = group();
    return items().filter(
      (item) =>
        (chosen === 'all' || item.groups.includes(chosen)) &&
        `${item.title} ${item.source} ${item.about}`
          .toLocaleLowerCase()
          .includes(wanted)
    );
  });
  const pluginsOnly = () => group() === 'plugins';

  return (
    <div class="flex min-h-0 flex-1 flex-col">
      <div class="flex flex-col gap-3 px-4 pt-3 pb-3">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-lg text-ink">{t('home.catalogTitle')}</h2>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t('home.galleryClose')}
            onClick={() => props.onClose()}
          >
            <XIcon class="size-4" />
          </Button>
        </div>
        <InputGroup size="md">
          <InputGroup.Addon>
            <MagnifyingGlassIcon />
          </InputGroup.Addon>
          <InputGroup.Input
            type="search"
            value={query()}
            placeholder={t('home.gallerySearch')}
            aria-label={t('home.gallerySearch')}
            onInput={(event) => setQuery(event.currentTarget.value)}
          />
        </InputGroup>
        <div
          role="group"
          aria-label={t('home.galleryGroups')}
          class="flex flex-wrap gap-1"
        >
          <For each={GROUPS}>
            {({ id, name }) => (
              <Button
                variant={group() === id ? 'primary' : 'secondary'}
                size="xs"
                aria-pressed={group() === id}
                onClick={() => setGroup(id)}
              >
                {t(name)}
              </Button>
            )}
          </For>
        </div>
      </div>
      <div class="min-h-0 flex-1 overflow-y-auto px-4 pb-4 touch:pb-[calc(max(var(--safe-bottom,0px),var(--mobile-content-inset-bottom,0px))+16px)]">
        <ul class="grid grid-cols-2 gap-x-3 gap-y-5">
          <For each={found()}>
            {(item) => {
              const shown = () => props.shown.includes(item.id);
              return (
                <GalleryCard
                  item={item}
                  shown={shown()}
                  onPress={() =>
                    shown() ? props.onHide(item.id) : props.onAdd(item.id)
                  }
                  onDrag={(dragged) =>
                    props.onDrag(dragged ? item.id : undefined)
                  }
                />
              );
            }}
          </For>
        </ul>
        <Show when={found().length === 0 && !pluginsOnly()}>
          <p role="status" class="py-6 text-sm text-ink-muted">
            {t('home.galleryNothing')}
          </p>
        </Show>
        <Show when={pluginsOnly() && props.onOpenPlugins}>
          <div class="flex flex-col items-start gap-3 py-5">
            <p class="text-sm text-ink-muted">{t('home.galleryPluginsHelp')}</p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => props.onOpenPlugins?.()}
            >
              <PuzzlePieceIcon class="size-4" />
              {t('home.galleryOpenPlugins')}
            </Button>
          </div>
        </Show>
      </div>
    </div>
  );
}
