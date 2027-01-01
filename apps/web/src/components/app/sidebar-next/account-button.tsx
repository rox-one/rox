import { AvatarSign } from '@app/features/living-profile/surfaces/avatar-sign';
import { useAnalytics } from '@app/lib/analytics/analytics-context';
import { t } from '@app/lib/i18n';
import { UserIcon } from '@core/component/UserIcon';
import { useSettingsState } from '@core/constant/SettingsState';
import { useEmail, useUserId } from '@core/context/user';
import { TOKENS } from '@core/hotkey/tokens';
import UserIconGlyph from '@icon/system/regular/user.svg';
import { isRealNamePart, useOwnUserName } from '@queries/auth/user-name-self';
import { Button, cn, pressHandlers } from '@ui';
import { createMemo, Show } from 'solid-js';
import { scaled } from './density-config';
import { useGoToKey } from './go-to-key';
import { NavButtonContent, navButton, navTooltipPlacement } from './nav-button';
import { useNavFrame } from './nav-frame';

/** The signed-in person's photo. Opens the Account page of Settings. */
export const AccountButton = (props: { active: boolean }) => {
  const frame = useNavFrame();
  const analytics = useAnalytics();
  const { openSettings, openSettingsInSplit } = useSettingsState();
  const userId = useUserId();
  const email = useEmail();
  const userName = useOwnUserName();

  // Prefer the user's real name (first/last); fall back to their email.
  const accountName = createMemo(() => {
    const name = userName();
    const parts = [name?.first_name, name?.last_name]
      .map((part) => part?.trim())
      .filter((part): part is string => isRealNamePart(part));
    return parts.length > 0 ? parts.join(' ') : email();
  });
  const description = () => {
    const name = accountName();
    return name ? t('nav.signedInAs', { name }) : undefined;
  };

  const open = (event: MouseEvent) => {
    event.preventDefault();
    analytics.track('sidebar_click', { view: 'account' });
    if (event.shiftKey) openSettingsInSplit('Account');
    else openSettings('Account');
  };

  const shortcut = useGoToKey({
    hotkey: '0',
    hotkeyToken: TOKENS.sidebar.goTo.account,
    description: () => t('nav.goTo', { label: t('nav.account') }),
    icon: UserIconGlyph,
    run: () => openSettings('Account'),
  });

  return (
    <Button
      aria-label={t('nav.account')}
      aria-description={description()}
      {...navButton(frame, { active: props.active, action: true })}
      tooltip={{
        content: description() ?? t('nav.account'),
        placement: navTooltipPlacement(frame),
        hotkey: shortcut,
      }}
      data-sidebar-next-item="account"
      {...pressHandlers(open)}
    >
      <NavButtonContent
        frame={frame}
        action
        caption={t('nav.account')}
        shortcut={shortcut}
        glyph={
          <span
            class={cn(
              'pointer-events-none shrink-0 rounded-full ring-offset-2 ring-offset-[var(--color-rail-bg)]',
              props.active && 'ring-1 ring-[var(--color-rail-active-ink)]'
            )}
            style={{ width: scaled(22), height: scaled(22) }}
          >
            <Show
              when={userId()}
              fallback={<span class="block size-full rounded-full bg-ink/10" />}
            >
              {(id) => (
                <AvatarSign>
                  <UserIcon
                    id={id()}
                    size="fill"
                    suppressClick
                    showTooltip={false}
                  />
                </AvatarSign>
              )}
            </Show>
          </span>
        }
      />
    </Button>
  );
};
