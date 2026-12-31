import { t } from '@app/lib/i18n';
import {
  authorizeGithub,
  describeGithubConnectError,
} from '@core/auth/authorize-github';
import { toast } from '@core/component/Toast/Toast';
import { useIsAuthenticated } from '@core/context/user';
import { useAddInboxFlow } from '@core/email-link';
import { fireAndForget } from '@core/util/fireAndForget';
import GithubIcon from '@icon/mcp-github.svg';
import IconGoogle from '@icon/rox-google.svg';
import {
  useGithubLinkStatusQuery,
  useInitGithubLinkMutation,
} from '@queries/auth';
import { useEmailLinksQuery } from '@queries/email/link';
import { Button } from '@ui';
import { createSignal, For, type JSX, Show } from 'solid-js';

/**
 * DEBUG: flip to `true` to simulate a connected GitHub account without running. Leave `false`
 * in committed code.
 */
const DEBUG_FAKE_GITHUB = false;
const DEBUG_FAKE_GITHUB_USERNAME = 'octocat';

/**
 * Onboarding step 1 — connect additional accounts once the user is signed in:
 * extra Gmail inboxes (up to the free limit, then the paywall) and their
 * GitHub account. The bottom of the page lists everything currently connected.
 */
export function OnboardingConnectAccounts() {
  const isAuthenticated = useIsAuthenticated();

  const linksQuery = useEmailLinksQuery();
  const addInbox = useAddInboxFlow();

  const githubLink = useGithubLinkStatusQuery();
  const initGithubLink = useInitGithubLinkMutation();

  // Locally-simulated GitHub connection, gated behind DEBUG_FAKE_GITHUB. Starts
  // connected when the flag is on; also set by connectGithub's debug shortcut.
  const [debugGithubConnected, setDebugGithubConnected] =
    createSignal(DEBUG_FAKE_GITHUB);

  const githubLinked = () =>
    debugGithubConnected() || githubLink.data?.status === 'linked';
  const githubLabel = () => {
    const username = debugGithubConnected()
      ? DEBUG_FAKE_GITHUB_USERNAME
      : githubLink.data?.username;
    return username ? `@${username}` : 'GitHub';
  };

  const hasConnectedAccounts = () =>
    (linksQuery.data?.links.length ?? 0) > 0 || githubLinked();

  const connectGithub = async () => {
    if (githubLinked()) return;
    if (DEBUG_FAKE_GITHUB) {
      setDebugGithubConnected(true);
      return;
    }
    try {
      const linked = await authorizeGithub(
        (callbackUrl) => initGithubLink.mutateAsync(callbackUrl),
        t('mobileOnboarding.githubFailed')
      );
      if (linked) toast.success(t('mobileOnboarding.githubConnected'));
    } catch (error) {
      console.error('connect github failed', error);
      toast.failure(
        describeGithubConnectError(error, t('mobileOnboarding.githubFailed'))
      );
    }
  };

  return (
    <div class="flex h-full flex-col gap-6 py-2">
      <header class="flex flex-col gap-2">
        <h1 class="font-[Roboto_Slab_Variable] text-2xl font-[315] tracking-tight text-ink">
          {t('mobileOnboarding.moreTitle')}
        </h1>
        <p class="font-[Inter_Variable] text-sm font-normal leading-6 text-ink-muted">
          {t('mobileOnboarding.moreBody')}
        </p>
      </header>
      <div class="flex flex-col gap-4">
        <div class="flex flex-col gap-2.5 rounded-2xl border border-edge-muted bg-surface-1/75 p-4">
          <Button
            variant="secondary"
            size="xl"
            class="border border-edge"
            disabled={!isAuthenticated()}
            onClick={() => fireAndForget(addInbox(), 'add-inbox')}
          >
            <IconGoogle class="size-5" aria-hidden="true" />
            {t('mobileOnboarding.anotherGmail')}
          </Button>
          <p class="font-[Inter_Variable] text-xs font-normal leading-5 text-ink-muted">
            {t('mobileOnboarding.anotherGmailBody')}
          </p>
        </div>

        <div class="flex flex-col gap-2.5 rounded-2xl border border-edge-muted bg-surface-1/75 p-4">
          <Button
            variant="secondary"
            size="xl"
            class="border border-edge"
            disabled={
              !isAuthenticated() || githubLinked() || initGithubLink.isPending
            }
            onClick={() => fireAndForget(connectGithub(), 'mobile-onboarding')}
          >
            <GithubIcon class="size-5" aria-hidden="true" />
            {githubLinked()
              ? t('mobileOnboarding.githubConnectedButton')
              : t('mobileOnboarding.connectGithub')}
          </Button>
          <p class="font-[Inter_Variable] text-xs font-normal leading-5 text-ink-muted">
            {t('mobileOnboarding.githubBody')}
          </p>
        </div>
      </div>

      <Show when={hasConnectedAccounts()}>
        <div class="mt-auto pt-2">
          <h2 class="pb-2 text-xs font-medium tracking-wide text-ink-extra-muted uppercase">
            {t('mobileOnboarding.connectedAccounts')}
          </h2>
          <div class="flex flex-col overflow-hidden rounded-2xl border border-edge bg-surface-1/80">
            <For each={linksQuery.data?.links ?? []}>
              {(link) => (
                <AccountRow
                  icon={<IconGoogle aria-hidden="true" />}
                  label={link.email_address}
                  badge={
                    link.is_primary ? t('mobileOnboarding.primary') : undefined
                  }
                />
              )}
            </For>
            <Show when={githubLinked()}>
              <AccountRow
                icon={<GithubIcon aria-hidden="true" />}
                label={githubLabel()}
              />
            </Show>
          </div>
        </div>
      </Show>
    </div>
  );
}

function AccountRow(props: {
  icon: JSX.Element;
  label: string;
  badge?: string;
}) {
  return (
    <div class="flex min-h-12 items-center justify-between gap-3 border-b border-edge-muted bg-surface px-4 py-2.5 last:border-b-0">
      <span class="flex min-w-0 items-center gap-3.5">
        <span class="size-4 shrink-0">{props.icon}</span>
        <span class="ph-no-capture truncate font-[Inter_Variable] text-sm font-normal text-ink">
          {props.label}
        </span>
      </span>
      <Show when={props.badge}>
        <span class="rounded-md border border-edge-muted bg-surface-1 px-1.5 py-0.5 text-xxs font-medium tracking-wide text-ink-muted uppercase">
          {props.badge}
        </span>
      </Show>
    </div>
  );
}
