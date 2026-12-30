import { t } from '@app/lib/i18n';
import CheckIcon from '@icon/system/regular/check.svg';
import LinkIcon from '@icon/system/regular/link.svg';
import { Button } from '@ui';
import { Skeleton } from '@ui/components/Skeleton';
import { For, Show } from 'solid-js';
import type { TeamInvite } from '../context/onboarding-context';
import { ContinueButton, SecondaryButton, SkipButton } from './controls';

/** Already on a team — auto-joined by domain, or just created/joined here. */
export function OnTeamPanel(props: {
  name: string;
  /** Teammates just emailed from this step; asks for a heads-up when > 0. */
  invited?: number;
  finishing: boolean;
  copyingLink: boolean;
  /** The link was just copied: the copy button shows a check. */
  copiedLink?: boolean;
  onCopyLink: () => void;
  onContinue: () => void;
}) {
  return (
    <div class="flex flex-col gap-3">
      <div class="flex flex-col items-center gap-2.5 rounded-2xl border border-edge bg-surface-1/85 px-5 py-6 text-center">
        <span class="flex size-10 items-center justify-center rounded-full bg-success-bg text-success ring-1 ring-success/20">
          <CheckIcon class="size-5" aria-hidden="true" />
        </span>
        <p class="text-sm font-medium text-ink">
          {t('onboardingSteps.teamMember', { name: props.name })}
        </p>
        {/* Copy must stay true for auto-join, invite-accept, and the
            optimistic mid-create flash alike. */}
        <Show
          when={(props.invited ?? 0) > 0}
          fallback={
            <p class="max-w-xs text-xs leading-5 text-ink-muted">
              {t('onboardingSteps.teamShared')}
            </p>
          }
        >
          <p class="max-w-xs text-xs leading-5 text-ink-muted">
            {t('onboardingSteps.teamInvited', { count: props.invited ?? 0 })}
          </p>
        </Show>
      </div>
      <ContinueButton
        label={
          props.finishing
            ? t('onboardingSteps.teamOpening')
            : t('onboardingSteps.next')
        }
        disabled={props.finishing}
        onClick={props.onContinue}
        secondary={
          <SecondaryButton
            label={t('onboardingSteps.teamCopyLink')}
            icon={<LinkIcon class="size-5 shrink-0" aria-hidden="true" />}
            copied={props.copiedLink ?? false}
            disabled={props.copyingLink || props.finishing}
            onClick={props.onCopyLink}
          />
        }
      />
    </div>
  );
}

/** Pending team invites — join one and move on. */
export function InvitesPanel(props: {
  invites: readonly TeamInvite[];
  joining: boolean;
  onJoin: (inviteId: string) => void;
  onSkip: () => void;
}) {
  return (
    <div class="flex flex-col gap-3">
      <For each={props.invites}>
        {(invite) => (
          <div class="flex items-center gap-3 rounded-2xl border border-edge bg-surface-1/85 px-4 py-3.5 text-sm transition-colors hover:border-ink/25 motion-reduce:transition-none">
            <span class="min-w-0 truncate text-ink">
              {t('onboardingSteps.teamInvite', { name: invite.invitedBy })}
            </span>
            <Button
              variant="primary"
              size="sm"
              class="ml-auto shrink-0"
              disabled={props.joining}
              onClick={() => props.onJoin(invite.id)}
            >
              {t('onboardingSteps.teamJoin')}
            </Button>
          </div>
        )}
      </For>
      <SkipButton disabled={props.joining} onClick={props.onSkip} />
    </div>
  );
}

/** The team panel while it loads; `message` names the wait for assistive tech. */
export function TeamStatus(props: { message: string }) {
  return (
    <Skeleton.Root
      label={props.message}
      class="flex flex-col items-center gap-3"
    >
      <Skeleton.Line size="lg" width={200} />
      <span class="flex w-full flex-col gap-2">
        <Skeleton.Box radius="full" class="h-10 w-full" />
        <Skeleton.Box radius="full" class="h-10 w-full" />
        <Skeleton.Box radius="full" class="h-10 w-full" />
      </span>
    </Skeleton.Root>
  );
}

export function TeamLoadError(props: { onRetry: () => void }) {
  return (
    <p
      role="alert"
      class="rounded-2xl border border-failure/25 bg-failure-bg/25 px-5 py-4 text-center text-sm text-ink-muted"
    >
      {t('onboardingSteps.teamLoadFailed')}{' '}
      <button
        type="button"
        class="rounded-sm font-medium text-ink underline underline-offset-4 transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        onClick={props.onRetry}
      >
        {t('common.tryAgain')}
      </button>
    </p>
  );
}
