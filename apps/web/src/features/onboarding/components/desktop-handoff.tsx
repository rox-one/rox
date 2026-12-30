import { t } from '@app/lib/i18n';
import { displayName } from '@core/constant/brand';
import ArrowRightIcon from '@icon/system/regular/arrow-right.svg';
import AndroidLogoIcon from '@phosphor-icons/core/assets/fill/android-logo-fill.svg?component-solid';
import AppleLogoIcon from '@phosphor-icons/core/assets/fill/apple-logo-fill.svg?component-solid';
import { Show } from 'solid-js';
import { RoxMarkTile } from './rox-mark-icon';

/**
 * The last screen for someone who onboarded in a phone browser: the app is
 * one tap away once a store lists it, and the browser still works.
 */
export function DesktopHandoff(props: {
  /** Undefined until the phone's store lists the app. */
  storeUrl: string | undefined;
  /** Picks the store's logo on the download button. */
  platform: 'ios' | 'android';
  onDownloadApp: () => void;
  onContinue: () => void;
}) {
  return (
    <div class="mx-auto flex w-full max-w-lg flex-col items-center py-2 text-center">
      <RoxMarkTile />
      <h1
        tabindex="-1"
        class="mt-8 font-[Roboto_Slab_Variable] text-[clamp(26px,7.4vw,30px)] font-[315] leading-[1.2] tracking-[-.025em] outline-none [text-wrap:balance]"
      >
        {t('onboardingSteps.desktopTitle', { product: displayName })}
      </h1>
      <p class="mt-5 max-w-[340px] font-[Inter_Variable] text-sm leading-6 text-ink-muted [text-wrap:balance]">
        {props.storeUrl
          ? t('onboardingSteps.desktopBodyStore')
          : t('onboardingSteps.desktopBody')}
      </p>
      <div class="mt-9 flex w-full max-w-xs flex-col items-stretch gap-3">
        <Show when={props.storeUrl}>
          {(storeUrl) => (
            <a
              href={storeUrl()}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => props.onDownloadApp()}
              class="flex min-h-14 items-center justify-center gap-3 rounded-full bg-ink px-6 py-4 text-base font-medium text-surface transition-opacity not-touch:hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
            >
              <Show
                when={props.platform === 'android'}
                fallback={
                  <AppleLogoIcon class="size-5 shrink-0" aria-hidden="true" />
                }
              >
                <AndroidLogoIcon class="size-5 shrink-0" aria-hidden="true" />
              </Show>
              {t('onboardingSteps.desktopDownload')}
            </a>
          )}
        </Show>
        <button
          type="button"
          onClick={() => props.onContinue()}
          class="flex min-h-14 items-center justify-center gap-3 rounded-full border border-edge bg-surface px-6 py-4 text-base font-medium text-ink transition-colors not-touch:hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
        >
          {t('onboardingSteps.desktopContinue')}
          <ArrowRightIcon class="size-5 shrink-0" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
