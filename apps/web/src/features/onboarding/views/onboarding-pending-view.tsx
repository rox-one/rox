import { t } from '@app/lib/i18n';
import { createSignal, onCleanup, Show } from 'solid-js';
import { SecondaryButton } from '../components/controls';
import { OnboardingShell } from '../components/onboarding-shell';
import { StepFallback } from '../components/step-fallback';

/** Past this, the placeholders alone read as a stuck screen. */
export const SLOW_PENDING_MS = 10_000;

/**
 * The onboarding frame while the session is still resolving, so a Google
 * sign-up return reads as one screen into onboarding instead of flashing the
 * signed-out slides first. A session that takes long gets a way to start over.
 */
export function OnboardingPendingView(props: { onStartAgain: () => void }) {
  const [slow, setSlow] = createSignal(false);
  const timer = setTimeout(() => setSlow(true), SLOW_PENDING_MS);
  onCleanup(() => clearTimeout(timer));
  return (
    <OnboardingShell wide>
      <StepFallback />
      <Show when={slow()}>
        <div role="status" class="flex flex-col items-center gap-4">
          <p class="text-center text-sm text-ink-muted">{t('desktopSignIn.slow')}</p>
          <SecondaryButton
            label={t('desktopSignIn.startAgain')}
            onClick={() => props.onStartAgain()}
          />
        </div>
      </Show>
    </OnboardingShell>
  );
}
