import { useAnalytics } from '@app/lib/analytics/analytics-context';
import { t } from '@app/lib/i18n';
import { RoxMark } from '@core/component/RoxMark';
import { useIsAuthenticated } from '@core/context/user';
import { useNavigate } from '@solidjs/router';
import { Button, Surface } from '@ui';
import { Stepper } from '@ui/components/Stepper';
import { createEffect, createSignal, For, onMount, Show } from 'solid-js';
import { OnboardingConnectAccounts } from './OnboardingConnectAccounts';
import { OnboardingCreateAccount } from './OnboardingCreateAccount';
import { OnboardingInbox } from './OnboardingInbox';

const CREATE_ACCOUNT_STEP = 0;
const LAST_STEP = 2;
const MOBILE_STEP_LABELS = [
  () => t('mobileOnboarding.stepAccount'),
  () => t('mobileOnboarding.stepConnect'),
  () => t('mobileOnboarding.stepInbox'),
] as const;

/**
 * `Stepper.transitions.scale` uses solid-transition-group's `mode: 'outin'`,
 * which mounts the entering step only after the exiting step's transition emits
 * `transitionend`. When that event never arrives (e.g. the exit transition is
 * cancelled or runs instantly), the switch wedges: the old step is left frozen
 * at `opacity-0` and the next step never mounts — exactly the "blank step 2"
 * symptom. A simultaneous transition (no `mode`) mounts the entering step
 * immediately so it can't wedge; the exiting step is positioned absolutely so
 * the two overlap during the cross-fade, and `pointer-events-none` keeps a
 * lingering exit node from eating taps.
 */
const STEP_TRANSITION = {
  enterActiveClass:
    'transition-all duration-200 ease-out motion-reduce:transition-none',
  enterClass: 'opacity-0 scale-95',
  enterToClass: 'opacity-100 scale-100',
  exitActiveClass:
    'transition-all duration-150 ease-in absolute inset-0 pointer-events-none motion-reduce:transition-none',
  exitClass: 'opacity-100 scale-100',
  exitToClass: 'opacity-0 scale-95',
};

/**
 * Native-mobile sign-up wizard: a logo-topped, Continue-footed pager that walks
 * a new user through creating an account, connecting their accounts, and info
 * panels. The first step has no Continue button — it auto-advances once the
 * user authenticates by connecting their primary Gmail.
 */
export function MobileOnboarding() {
  const [step, setStep] = createSignal(CREATE_ACCOUNT_STEP);
  const navigate = useNavigate();
  const analytics = useAnalytics();
  const isAuthenticated = useIsAuthenticated();

  onMount(() => {
    analytics.pageView('mobile_onboarding');
  });

  // The create-account step has no Continue button; advance to the connect step
  // as soon as the SSO sign-in flips the user to authenticated.
  createEffect(() => {
    if (step() === CREATE_ACCOUNT_STEP && isAuthenticated()) {
      setStep(CREATE_ACCOUNT_STEP + 1);
    }
  });

  const onContinue = () => {
    if (step() >= LAST_STEP) {
      navigate('/', { replace: true });
      return;
    }
    setStep(step() + 1);
  };

  return (
    <div class="relative flex size-full overflow-hidden px-4 pt-[calc(var(--safe-top)+1.5rem)] pb-[calc(var(--safe-bottom)+1.5rem)] sm:px-6 sm:pt-[calc(var(--safe-top)+2rem)] sm:pb-[calc(var(--safe-bottom)+2rem)]">
      <Surface
        depth={1}
        class="mt-(--mobile-content-inset-top) flex flex-col rounded-3xl border border-edge-muted/70"
      >
        <div class="flex shrink-0 flex-col items-center gap-3 pt-7 pb-4">
          <RoxMark state="intro" class="size-16" />
          <nav
            aria-label={t('onboardingSteps.progress')}
            class="flex flex-col items-center gap-1.5"
          >
            <ol class="flex items-center gap-1.5">
              <For each={MOBILE_STEP_LABELS}>
                {(label, idx) => {
                  const isCurrent = () => idx() === step();
                  const isDone = () => idx() < step();
                  return (
                    <li aria-current={isCurrent() ? 'step' : undefined}>
                      <span
                        aria-hidden="true"
                        class="block h-1 rounded-full transition-[width,background-color] duration-200 motion-reduce:transition-none"
                        classList={{
                          'w-7 bg-ink': isCurrent(),
                          'w-4 bg-ink/45': isDone(),
                          'w-4 bg-edge': !isCurrent() && !isDone(),
                        }}
                      />
                      <span class="sr-only">
                        {isDone()
                          ? t('onboardingSteps.stepDone', { step: label() })
                          : isCurrent()
                            ? t('onboardingSteps.stepCurrent', {
                                step: label(),
                              })
                            : label()}
                      </span>
                    </li>
                  );
                }}
              </For>
            </ol>
            <span
              aria-hidden="true"
              class="font-[Inter_Variable] text-[11px] font-normal leading-none text-ink-extra-muted tabular-nums"
            >
              {step() + 1} / {MOBILE_STEP_LABELS.length} ·{' '}
              {MOBILE_STEP_LABELS[step()]()}
            </span>
          </nav>
        </div>

        <div class="min-h-0 grow overflow-y-auto px-5 pb-2 sm:px-6">
          <div class="mx-auto h-full w-full max-w-md">
            <Stepper class="h-full" step={step()} transition={STEP_TRANSITION}>
              <Stepper.Step>
                <OnboardingCreateAccount />
              </Stepper.Step>
              <Stepper.Step>
                <OnboardingConnectAccounts />
              </Stepper.Step>
              <Stepper.Step>
                <OnboardingInbox />
              </Stepper.Step>
            </Stepper>
          </div>
        </div>

        <Show when={step() > CREATE_ACCOUNT_STEP}>
          <div class="mx-auto w-full max-w-md shrink-0 border-t border-edge-muted/60 px-5 pt-4 pb-5 sm:px-6 sm:pt-5 sm:pb-6">
            <Button
              variant="primary"
              size="xl"
              class="w-full"
              onClick={onContinue}
            >
              {step() >= LAST_STEP
                ? t('mobileOnboarding.getStarted')
                : t('signIn.continue')}
            </Button>
          </div>
        </Show>
      </Surface>
    </div>
  );
}
