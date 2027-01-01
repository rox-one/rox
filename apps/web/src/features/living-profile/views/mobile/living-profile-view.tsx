import { t } from '@app/lib/i18n';
import { MobileHeader } from '@components/app/mobile-header/mobile-header';
import LockIcon from '@icon/system/regular/lock-simple.svg';
import { Show } from 'solid-js';
import { placeTitle } from '../../components/place-title';
import type { ProfileScreen } from '../../primitives/profile-screen';
import { ProfileContent } from '../shared/profile-content';
import { ProfileTabs } from '../shared/profile-tabs';

/** Touch: one column. Back from a fact comes from the shell's header. */
export function MobileLivingProfileView(props: { screen: ProfileScreen }) {
  const title = () => placeTitle(props.screen.place());
  return (
    <div class="flex h-full min-h-0 flex-col pt-(--mobile-content-inset-top)">
      <MobileHeader>
        <MobileHeader.Title label={title() ?? t('livingProfile.title')} />
      </MobileHeader>
      <main class="@container min-h-0 flex-1 overflow-y-auto px-4 py-3 pb-[calc(var(--safe-bottom,0px)+96px)]">
        <div class="flex flex-col gap-3">
          <Show when={!title() && props.screen.overview.data()}>
            <ProfileTabs screen={props.screen} />
          </Show>
          <ProfileContent screen={props.screen} />
          <p class="flex items-center justify-center gap-1.5 text-xs text-ink-muted">
            <LockIcon class="size-3.5" aria-hidden="true" />
            {t('livingProfile.onlyYou')}
          </p>
        </div>
      </main>
    </div>
  );
}
