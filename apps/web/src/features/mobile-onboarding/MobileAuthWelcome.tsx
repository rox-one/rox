import { useAnalytics } from '@app/lib/analytics/analytics-context';
import { t } from '@app/lib/i18n';
import { RoxMark } from '@core/component/RoxMark';
import { useNavigate } from '@solidjs/router';
import { Button, Surface } from '@ui';
import { onMount } from 'solid-js';

/**
 * Native-mobile entry screen shown to unauthenticated users (via `/welcome`).
 * Routes new users into the mobile onboarding wizard and existing users to the
 * standard Login screen.
 */
export function MobileAuthWelcome() {
  const navigate = useNavigate();
  const analytics = useAnalytics();

  onMount(() => {
    analytics.pageView('mobile_auth_welcome');
  });

  return (
    <div class="relative flex size-full items-center justify-center overflow-hidden p-5 sm:p-8">
      <div class="w-full max-w-105">
        <Surface depth={1} class="rounded-3xl border border-edge-muted/70">
          <div class="flex flex-col items-center gap-3 px-6 py-10 text-center sm:px-8">
            <RoxMark state="intro" class="size-20" />
            <h1 class="font-[Roboto_Slab_Variable] text-2xl font-[315] tracking-tight text-ink">
              {t('signIn.welcome', { name: 'Rox' })}
            </h1>
            <p class="max-w-xs font-[Inter_Variable] text-sm font-normal leading-5 text-ink-muted">
              {t('signIn.mobileIntro')}
            </p>
          </div>
          <div class="flex flex-col gap-3 px-6 pb-8 sm:px-8">
            <Button
              variant="secondary"
              size="xl"
              onClick={() => navigate('/onboarding')}
            >
              {t('signIn.newAccount')}
            </Button>
            <Button
              variant="secondary"
              size="xl"
              class="border border-edge-muted"
              onClick={() => navigate('/login')}
            >
              {t('signIn.existingAccount')}
            </Button>
          </div>
        </Surface>
      </div>
    </div>
  );
}
