import { t } from '@app/lib/i18n';
import { globalSplitManager } from '@app/signal/splitLayout';
import { defaultPageContent } from '@components/app/sidebar-next/default-page';
import { splitBackInterceptor } from '@components/app/split-layout/back-interceptor';
import {
  DesktopTabRow,
  DesktopTabStrip,
} from '@components/app/tab-layout/DesktopTabStrip';
import { TOKENS } from '@core/hotkey/tokens';
import { hasOverlayTitleBar } from '@core/util/platform';
import CaretLeftIcon from '@icon/system/regular/caret-left.svg';
import CaretRightIcon from '@icon/system/regular/caret-right.svg';
import ColumnsPlusIcon from '@icon/system/regular/columns-plus-right.svg';
import RowsPlusIcon from '@icon/system/regular/rows-plus-bottom.svg';
import { Button, cn } from '@ui';
import { Show, useContext } from 'solid-js';
import {
  TitleBarContext,
  useTitleBarUnderNavigation,
} from './title-bar-context';

export function DesktopTitleBar() {
  const titleBar = useContext(TitleBarContext);
  return (
    <Show
      when={!titleBar?.controlsHidden.on()}
      fallback={<TitleBarDragRegion />}
    >
      {/* `pt` centers the controls 22px down, on the traffic lights
          (`trafficLightPosition` in the Tauri macOS config), not on the bar. */}
      <TitleBarControls class="absolute inset-x-0 top-0 h-(--title-bar-height) pt-[calc(4px/var(--desktop-zoom,1))] pl-(--title-bar-inset)" />
    </Show>
  );
}

/**
 * The title bar's row under a navigation bar that took the window's top edge:
 * Back and Forward, the window tabs, and the split buttons.
 */
export function TitleBarUnderNavigation() {
  useTitleBarUnderNavigation();
  return (
    <Show
      when={hasOverlayTitleBar()}
      fallback={<DesktopTabRow underNavigation />}
    >
      <TitleBarControls class="h-9 shrink-0 pl-3" />
    </Show>
  );
}

/** Moves the window from its top edge; above the page, which may reach under it. */
function TitleBarDragRegion() {
  return (
    <div
      data-tauri-drag-region
      data-desktop-title-bar
      class="absolute inset-x-0 top-0 z-60 h-(--title-bar-height) select-none"
    />
  );
}

function TitleBarControls(props: { class: string }) {
  const activeSplit = () => globalSplitManager()?.activeSplit();

  return (
    <div
      data-tauri-drag-region
      data-desktop-title-bar
      class={cn(
        'flex items-center justify-between pr-3 select-none',
        props.class
      )}
    >
      <div class="flex items-center gap-1">
        <Button
          aria-label={t('splitMenu.goBack')}
          tooltip={{
            content: t('splitMenu.goBack'),
            hotkey: TOKENS.split.go.back,
          }}
          variant="ghost"
          size="icon-sm"
          disabled={!activeSplit()?.canGoBack()}
          onClick={() => {
            if (splitBackInterceptor()?.()) return;
            activeSplit()?.goBack();
          }}
        >
          <CaretLeftIcon class="size-4" />
        </Button>
        <Button
          aria-label={t('splitMenu.goForward')}
          tooltip={{
            content: t('splitMenu.goForward'),
            hotkey: TOKENS.split.go.forward,
          }}
          variant="ghost"
          size="icon-sm"
          disabled={!activeSplit()?.canGoForward()}
          onClick={() => activeSplit()?.goForward()}
        >
          <CaretRightIcon class="size-4" />
        </Button>
      </div>
      <div
        data-tauri-drag-region
        class="flex h-full min-w-0 flex-1 items-center"
      >
        <DesktopTabStrip />
      </div>
      <Show when={globalSplitManager()}>
        {(manager) => {
          const activeId = () => manager().activeSplitId();
          /** Room to split the active split toward `side`; with none active, room at the end. */
          const canSplit = (side: 'right' | 'below') => {
            const active = activeId();
            if (!active) return manager().canAppendSplit();

            return manager().canSplit(active, side);
          };
          /** Opens the default page splitting the active split toward `side`. */
          const openDefaultPage = (side: 'right' | 'below') => {
            const active = activeId();
            manager().openWithSplit(defaultPageContent(), {
              preferNewSplit: true,
              allowDuplicate: true,
              replaceWhenFull: false,
              activate: true,
              beside: active && { split: active, side },
            });
          };

          return (
            <div class="flex items-center gap-1">
              <Button
                aria-label={t('splitMenu.newSplitBelow')}
                tooltip={{
                  content: t('splitMenu.newSplitBelow'),
                  hotkey: TOKENS.global.createNewSplitBelow,
                }}
                variant="ghost"
                size="icon-sm"
                disabled={!canSplit('below')}
                onClick={() => openDefaultPage('below')}
              >
                <RowsPlusIcon class="size-4" />
              </Button>
              <Button
                aria-label={t('splitMenu.newSplit')}
                tooltip={{
                  content: t('splitMenu.newSplit'),
                  hotkey: TOKENS.global.createNewSplit,
                }}
                variant="ghost"
                size="icon-sm"
                disabled={!canSplit('right')}
                onClick={() => openDefaultPage('right')}
              >
                <ColumnsPlusIcon class="size-4" />
              </Button>
            </div>
          );
        }}
      </Show>
    </div>
  );
}
