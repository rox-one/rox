import { t } from '@app/lib/i18n';
import CaretRightIcon from '@icon/system/regular/caret-right.svg';
import LockIcon from '@icon/system/regular/lock-simple.svg';
import { Button } from '@ui';
import { Show } from 'solid-js';
import { placeTitle } from '../components/place-title';
import type { ProfileScreen } from '../primitives/profile-screen';
import { ProfileContent } from './shared/profile-content';
import { ProfileTabs } from './shared/profile-tabs';

/** Desktop: the three parts in the header, or the way back from one thing. */
export function LivingProfileView(props: { screen: ProfileScreen }) {
  const place = () => props.screen.place();
  return (
    <div class="@container flex h-full min-h-0 flex-col">
      <header class="flex min-h-14 shrink-0 flex-wrap items-center gap-3 border-b border-edge-muted px-4 py-2">
        <Show
          when={placeTitle(place())}
          fallback={
            <Show
              when={props.screen.overview.data()}
              fallback={
                <span class="text-base font-semibold text-ink">
                  {t('livingProfile.title')}
                </span>
              }
            >
              <ProfileTabs screen={props.screen} />
            </Show>
          }
        >
          {(title) => (
            <nav
              aria-label={t('livingProfile.breadcrumbLabel')}
              class="flex min-w-0 items-center gap-1 text-sm"
            >
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  props.screen.open({
                    kind: place()?.kind === 'source' ? 'sources' : 'twin',
                  })
                }
              >
                {place()?.kind === 'source'
                  ? t('livingProfile.sources')
                  : t('livingProfile.title')}
              </Button>
              <CaretRightIcon
                class="size-3 shrink-0 text-ink-extra-muted"
                aria-hidden="true"
              />
              <span
                aria-current="page"
                class="truncate px-1 font-semibold text-ink"
              >
                {title()}
              </span>
            </nav>
          )}
        </Show>
        <span class="ml-auto flex items-center gap-1.5 text-xs text-ink-muted">
          <LockIcon class="size-3.5" aria-hidden="true" />
          {t('livingProfile.onlyYou')}
        </span>
      </header>
      <main class="min-h-0 flex-1 overflow-y-auto p-4">
        <ProfileContent screen={props.screen} />
      </main>
    </div>
  );
}
