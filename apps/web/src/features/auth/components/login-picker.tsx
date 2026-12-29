import { t } from '@app/lib/i18n';
import IconApple from '@icon/rox-apple.svg';
import ArrowRight from '@icon/system/regular/arrow-right.svg';
import { Show } from 'solid-js';
import type { BrowserSignInPhase } from '../core/desktop-sign-in';
import { BrowserSignInButton } from './browser-sign-in-button';
import { AuthButton, FormError } from './form-fields';

export function LoginPicker(props: {
  /** Sign in with Apple is required for App Store review and iOS-only. */
  showApple: boolean;
  onApple: () => void;
  onEmail: () => void;
  /** Desktop app: the browser's session or passkey signs in, email comes second. */
  browser?: { phase: BrowserSignInPhase; onStart: () => void };
  /** Browsers: a saved passkey signs in without an email address. */
  passkey?: { busy: boolean; error?: string; onStart: () => void };
}) {
  return (
    <div class="flex flex-col gap-3">
      <Show
        when={props.browser}
        fallback={
          <AuthButton
            autofocus
            onClick={props.onEmail}
            aria-label={t('signIn.continueEmail')}
            title={t('signIn.continueEmail')}
          >
            <ArrowRight class="size-6 shrink-0" aria-hidden="true" />
          </AuthButton>
        }
      >
        {(browser) => (
          <>
            <BrowserSignInButton
              phase={browser().phase}
              onStart={browser().onStart}
            />
            <AuthButton variant="ghost" onClick={props.onEmail}>
              {t('signIn.continueEmail')}
            </AuthButton>
          </>
        )}
      </Show>
      <Show when={props.passkey}>
        {(passkey) => (
          <>
            <FormError message={passkey().error} />
            <AuthButton
              variant="secondary"
              disabled={passkey().busy}
              onClick={passkey().onStart}
            >
              {t('signIn.usePasskey')}
            </AuthButton>
          </>
        )}
      </Show>
      <Show when={props.showApple}>
        <AuthButton variant="secondary" onClick={props.onApple}>
          <IconApple
            viewBox="0 0 24 24"
            class="size-5 shrink-0"
            aria-hidden="true"
          />
          {t('signIn.continueApple')}
        </AuthButton>
      </Show>
    </div>
  );
}
