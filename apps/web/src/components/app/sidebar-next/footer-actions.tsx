import { ManagedByIndicator } from '@app/features/account-manager/managed-by-indicator';
import { useAnalytics } from '@app/lib/analytics/analytics-context';
import { useFeatureFlag } from '@app/lib/analytics/posthog';
import { AdditiveSlot } from '@app/lib/extension-host/views/extension-slot';
import { t } from '@app/lib/i18n';
import { globalSplitManager } from '@app/signal/splitLayout';
import { SidebarOpenInSplitMenu } from '@components/app/app-sidebar/sidebar';
import { OPEN } from '@core/constant/availability';
import { enableTimeTracking } from '@core/constant/featureFlags';
import { useSettingsState } from '@core/constant/SettingsState';
import { useSettingsTabAvailable } from '@core/constant/settingsTabsConfig';
import { TOKENS } from '@core/hotkey/tokens';
import { isTouchDevice } from '@core/mobile/isTouchDevice';
import { lazyNamed } from '@core/util/lazyNamed';
import { isDesktopPlatform } from '@core/util/platform';
import GearFillIcon from '@icon/system/fill/gear-fill.svg';
import DownloadIcon from '@icon/system/regular/download-simple.svg';
import GearIcon from '@icon/system/regular/gear.svg';
import { Button, cn, pressHandlers } from '@ui';
import { Show, Suspense } from 'solid-js';
import { AccountButton } from './account-button';
import { useAppUpdate } from './app-update';
import { ACTION_GLYPH_SIZE } from './density-config';
import { useGoToKey } from './go-to-key';
import { HelpMenu } from './help-menu';
import { NavButtonContent, navButton, navTooltipPlacement } from './nav-button';
import { useNavFrame } from './nav-frame';
import { NavGlyph } from './nav-glyph';
import { ReturnToCallButton } from './return-to-call-button';
import { UpdateButton } from './update-button';

const RunningTimerRail = lazyNamed(
  () => import('../../../features/time-tracking/running-timer-indicator'),
  'RunningTimerRail'
);

const SETTINGS_CONTENT = { type: 'component', id: 'settings' } as const;

const isSettingsActive = () => {
  const content = globalSplitManager()?.activeSplit()?.content();
  return (
    content?.type === SETTINGS_CONTENT.type &&
    content.id === SETTINGS_CONTENT.id
  );
};

/**
 * Opens the Downloads settings page (desktop installers and the phone
 * apps). Drawn like Help and Settings beside it, and hidden wherever the
 * page is unavailable or has nothing to download yet. The desktop app is
 * already installed, so it keeps the page in Settings but not on the rail.
 */
export const DownloadsButton = () => {
  const isTabAvailable = useSettingsTabAvailable();
  return (
    <Show
      when={
        !isDesktopPlatform() &&
        (OPEN.installers.length > 0 || OPEN.phoneApps.length > 0) &&
        isTabAvailable('Downloads')
      }
    >
      <OpenDownloadsButton />
    </Show>
  );
};

function OpenDownloadsButton() {
  const frame = useNavFrame();
  const analytics = useAnalytics();
  const { openSettings, openSettingsInSplit, activeTabId } = useSettingsState();
  const isActive = () => isSettingsActive() && activeTabId() === 'Downloads';

  const open = (event: MouseEvent) => {
    event.preventDefault();
    analytics.track('sidebar_click', { view: 'downloads' });
    if (event.shiftKey) openSettingsInSplit('Downloads');
    else openSettings('Downloads');
  };
  const shortcut = useGoToKey({
    hotkey: '2',
    hotkeyToken: TOKENS.sidebar.goTo.downloads,
    description: () => t('nav.goTo', { label: t('nav.downloads') }),
    icon: DownloadIcon,
    run: () => openSettings('Downloads'),
  });

  return (
    <Button
      aria-label={t('nav.downloads')}
      {...navButton(frame, { active: isActive(), action: true })}
      tooltip={{
        content: t('nav.downloads'),
        placement: navTooltipPlacement(frame),
        hotkey: shortcut,
      }}
      data-sidebar-next-item="downloads"
      {...pressHandlers(open)}
    >
      <NavButtonContent
        frame={frame}
        action
        caption={t('nav.downloads')}
        shortcut={shortcut}
        glyph={
          <NavGlyph
            icon={DownloadIcon}
            itemId="download"
            iconSet={frame.style().iconSet}
            isometricLook={frame.style().isometricLook}
            size={ACTION_GLYPH_SIZE}
          />
        }
      />
    </Button>
  );
}

/** A ready app update, wherever the navigation is placed. */
export const ReadyUpdateButton = () => {
  const update = useAppUpdate();
  // Keyed by id: a new update remounts the button, so its popover opens again.
  return (
    <Show when={!isTouchDevice() && update()?.id} keyed>
      {(_id) => (
        <Show when={update()}>
          {(current) => <UpdateButton update={current} />}
        </Show>
      )}
    </Show>
  );
};

/**
 * The navigation's own actions, at the rail's bottom or the bar's end: the
 * current call and timer, a ready app update, Downloads (in a browser), help,
 * the agent acting as this account (while one is), Settings, and last the
 * account's photo, so people with several accounts can tell which one they are
 * in. The photo opens the Account page.
 */
export const FooterActions = (props: {
  onMenuOpenChange?: (open: boolean) => void;
}) => {
  const frame = useNavFrame();
  const isTop = () => frame.position === 'top';
  const timeTrackingFlag = useFeatureFlag(enableTimeTracking);
  const analytics = useAnalytics();
  const { openSettings, openSettingsInSplit, settingsOpen, activeTabId } =
    useSettingsState();

  // An open settings split keeps its section; a fresh open lands on Account.
  const currentTab = () => (settingsOpen() ? activeTabId() : undefined);
  const accountActive = () => isSettingsActive() && activeTabId() === 'Account';
  // One of the two buttons is the current page, never both.
  const settingsActive = () => isSettingsActive() && !accountActive();

  const open = (event: MouseEvent) => {
    event.preventDefault();
    analytics.track('sidebar_click', { view: 'settings' });
    if (event.shiftKey) openSettingsInSplit(currentTab());
    else openSettings(currentTab());
  };

  return (
    <div
      class={cn(
        'flex shrink-0 items-center gap-0.5',
        !isTop() && 'w-full flex-col'
      )}
    >
      <ReturnToCallButton />
      <Show when={timeTrackingFlag().enabled}>
        <Suspense fallback={null}>
          <RunningTimerRail />
        </Suspense>
      </Show>
      <Show when={!isTop()}>
        <div class="flex w-full flex-col items-center gap-1 empty:hidden">
          <AdditiveSlot slot="sidebar-footer-disclosure" props={{}} />
        </div>
      </Show>
      <ReadyUpdateButton />
      <DownloadsButton />
      <HelpMenu />
      <ManagedByIndicator compact />
      <SidebarOpenInSplitMenu
        content={() => SETTINGS_CONTENT}
        // Route through settings state so the menu reuses an open settings
        // split (there is only ever one) and keeps its section.
        onOpenCurrentSplit={() => openSettings(currentTab())}
        onOpenNewSplit={() => openSettingsInSplit(currentTab())}
        onOpenChange={props.onMenuOpenChange}
        triggerClass={isTop() ? 'flex w-auto h-auto' : 'flex w-full h-auto'}
      >
        <Button
          aria-label={t('nav.settings')}
          {...navButton(frame, { active: settingsActive(), action: true })}
          tooltip={{
            content: t('nav.settings'),
            placement: navTooltipPlacement(frame),
            hotkey: TOKENS.global.toggleSettings,
          }}
          data-sidebar-next-item="settings"
          {...pressHandlers(open)}
        >
          <NavButtonContent
            frame={frame}
            action
            caption={t('nav.settings')}
            shortcut={[TOKENS.global.toggleSettings]}
            glyph={
              <NavGlyph
                icon={GearIcon}
                iconActive={GearFillIcon}
                active={settingsActive()}
                activeStyle={frame.style().activeGlyph}
                itemId="settings"
                iconSet={frame.style().iconSet}
                isometricLook={frame.style().isometricLook}
                size={ACTION_GLYPH_SIZE}
              />
            }
          />
        </Button>
      </SidebarOpenInSplitMenu>
      <AccountButton active={accountActive()} />
    </div>
  );
};
