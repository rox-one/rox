import ArrowLeft from '@icon/system/regular/arrow-left.svg';
import type { BrowserSignInPhase } from '../core/desktop-sign-in';
import { BrowserSignInButton } from './browser-sign-in-button';
import { entryCopy } from './entry-copy';
import { AuthButton } from './form-fields';

/**
 * The passkey step in the desktop app. The system offers the site's passkeys
 * to browsers and not to the app, so the step finishes there.
 */
export function PasskeyInBrowser(props: {
  phase: BrowserSignInPhase;
  onStart: () => void;
  onBack: () => void;
}) {
  const copy = () => entryCopy();
  return (
    <div class="flex flex-col gap-3.5">
      <p class="px-2 text-center font-['Inter',sans-serif] text-sm font-light not-italic leading-relaxed text-ink-muted">
        {copy().passkeyInBrowser}
      </p>
      <BrowserSignInButton phase={props.phase} onStart={props.onStart} />
      <AuthButton
        variant="ghost"
        onClick={props.onBack}
        aria-label="Back"
        class="text-sm"
      >
        <ArrowLeft class="size-4 shrink-0" aria-hidden="true" />
        <span>Back</span>
      </AuthButton>
    </div>
  );
}
