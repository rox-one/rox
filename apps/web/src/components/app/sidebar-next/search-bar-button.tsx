import { requestSearchFocus } from '@app/features/next-soup/soup-view/search-controllers';
import { useAnalytics } from '@app/lib/analytics/analytics-context';
import { t } from '@app/lib/i18n';
import { globalSplitManager } from '@app/signal/splitLayout';
import { navigateToSidebarView } from '@components/app/app-sidebar/sidebar';
import { TOKENS } from '@core/hotkey/tokens';
import MagnifyingGlassIcon from '@icon/system/regular/magnifying-glass.svg';
import { Button, cn } from '@ui';
import { Show } from 'solid-js';
import { useSplitLayout } from '../split-layout/layout';
import { ACTION_GLYPH_SIZE } from './density-config';
import {
  NAV_ACTION_SURFACE,
  NavButtonContent,
  navButton,
  navTooltipPlacement,
} from './nav-button';
import { useNavFrame } from './nav-frame';
import { NavGlyph } from './nav-glyph';

/** Opens Search from the compact rail; Shift+click opens it in a new split. */
export const SearchRailButton = () => {
  const frame = useNavFrame();
  const analytics = useAnalytics();
  const { openWithSplit } = useSplitLayout();
  const openSearch = (newSplit: boolean) => {
    analytics.track('sidebar_click', { view: 'search' });

    let split = globalSplitManager()?.activeSplit();
    const content = split?.content();

    if (
      !newSplit &&
      split &&
      content?.type === 'component' &&
      content.id === 'search'
    ) {
      requestSearchFocus(split.id);
      globalSplitManager()?.returnFocus();
      return;
    }

    split = navigateToSidebarView({
      viewId: 'search',
      shiftKey: newSplit,
      openWithSplit,
      referredFrom: 'sidebar',
    });
    if (split) requestSearchFocus(split.id);
    globalSplitManager()?.returnFocus();
  };

  return (
    <Button
      aria-label={t('nav.search')}
      {...navButton(frame, { action: true, named: frame.namedActions() })}
      tooltip={{
        content: t('nav.search'),
        placement: navTooltipPlacement(frame),
        hotkey: TOKENS.sidebar.goTo.search,
        disabled: !frame.actionTooltips(),
      }}
      data-sidebar-next-search=""
      onClick={(event: MouseEvent) => openSearch(event.shiftKey)}
    >
      <Show when={frame.namedActions()}>
        <span
          aria-hidden="true"
          class={cn(
            'pointer-events-none absolute inset-0 rounded-[inherit]',
            NAV_ACTION_SURFACE
          )}
        />
      </Show>
      <NavButtonContent
        frame={frame}
        action
        named={frame.namedActions()}
        caption={t('nav.search')}
        shortcut={[TOKENS.sidebar.goTo.search]}
        glyph={
          <NavGlyph
            icon={MagnifyingGlassIcon}
            itemId="search"
            iconSet={frame.style().iconSet}
            isometricLook={frame.style().isometricLook}
            size={ACTION_GLYPH_SIZE}
          />
        }
      />
    </Button>
  );
};
