import { useSsoLogin } from '@app/features/auth/useSsoLogin';
import { GOOGLE_GMAIL_IDP } from '@core/auth/email';
import IconGoogle from '@icon/rox-google.svg';
import { useNavigate } from '@solidjs/router';
import { Button } from '@ui';

/**
 * Onboarding step 0 — create the account by connecting the primary Gmail via
 * SSO sign-in. There is no Continue button here: once the SSO flow completes
 * `useIsAuthenticated()` flips true and `MobileOnboarding` auto-advances to the
 * next step. The escape hatch creates an account without connecting email.
 */
export function OnboardingCreateAccount() {
  const navigate = useNavigate();
  const startSsoLogin = useSsoLogin({ signupMode: true });

  return (
    <div class="flex flex-col gap-6 py-2">
      <header class="flex flex-col gap-3">
        <h1 class="font-[Roboto_Slab_Variable] text-2xl font-[315] tracking-tight text-ink">
          Welcome to Rox
        </h1>
        <p class="font-[Inter_Variable] text-sm font-normal leading-6 text-ink-muted">
          Connect a Gmail account to start syncing your emails, contacts, and
          attachments.
        </p>
        <p class="font-[Inter_Variable] text-sm font-normal leading-6 text-ink-muted">
          This will be your primary email account that you will use to sign in
          to Rox.
        </p>
      </header>

      <div class="flex flex-col gap-3 pt-1">
        <Button
          variant="secondary"
          size="xl"
          onClick={() => startSsoLogin(GOOGLE_GMAIL_IDP)}
        >
          <IconGoogle class="size-5" aria-hidden="true" />
          Connect Gmail
        </Button>
        <button
          type="button"
          class="self-start rounded-sm py-2 text-xs font-normal text-ink-muted underline underline-offset-4 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink motion-reduce:transition-none"
          onClick={() => navigate('/signup')}
        >
          Create account without connecting email
        </button>
      </div>
    </div>
  );
}
