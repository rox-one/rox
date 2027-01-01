import {
  SetupLink,
  SetupStep,
} from '@app/features/settings/components/runtime-setup-steps';
import { formatLocale, t } from '@app/lib/i18n';
import KeyIcon from '@icon/system/regular/key.svg';
import { Button, Input, SecretInput } from '@ui';
import { createSignal, createUniqueId, Show } from 'solid-js';
import { GITLAB_COM, gitlabOrigin, gitlabTokenPage } from '../core/gitlab';

export type GitlabAccountDisplay = {
  host: string;
  username: string;
  /** The token's last day, `YYYY-MM-DD`, when GitLab told. */
  tokenExpiresOn?: string;
  /** GitLab no longer takes the token. */
  refused: boolean;
};

const dayLabel = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString(formatLocale());

/** The connected account, and what can be done about it. */
export function GitlabAccount(props: {
  account: GitlabAccountDisplay;
  pending: boolean;
  onReplace: () => void;
  onDisconnect: () => void;
}) {
  return (
    <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
      <div class="flex min-w-0 flex-col gap-1">
        <p class="ph-no-capture break-words text-sm font-medium text-ink">
          @{props.account.username}
        </p>
        <p class="break-words text-sm text-ink-muted">
          {props.account.host.replace('https://', '')}
        </p>
        <Show
          when={!props.account.refused}
          fallback={
            <p class="text-sm text-failure" role="alert">
              {t('workConnections.gitlabRefused')}
            </p>
          }
        >
          <Show when={props.account.tokenExpiresOn}>
            {(day) => (
              <p class="text-xs text-ink-extra-muted">
                {t('workConnections.gitlabExpires', { date: dayLabel(day()) })}
              </p>
            )}
          </Show>
        </Show>
      </div>
      <div class="flex flex-wrap gap-2">
        <Button
          variant={props.account.refused ? 'primary' : 'secondary'}
          size="sm"
          onClick={() => props.onReplace()}
        >
          {t('workConnections.gitlabReplace')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          class="text-negative"
          disabled={props.pending}
          onClick={() => props.onDisconnect()}
        >
          {t('workConnections.disconnect')}
        </Button>
      </div>
    </div>
  );
}

/** Two steps: make a token in GitLab, paste it here. */
export function GitlabSteps(props: {
  /** The address to start from when replacing a token. */
  host?: string;
  pending: boolean;
  error?: string;
  onConnect: (request: { host: string; token: string }) => void;
  onCancel?: () => void;
}) {
  const hostId = createUniqueId();
  const tokenId = createUniqueId();
  const [host, setHost] = createSignal(
    props.host?.replace('https://', '') ?? GITLAB_COM
  );
  const [token, setToken] = createSignal('');
  const origin = () => gitlabOrigin(host());
  const ready = () =>
    !props.pending && origin() !== undefined && token().trim().length > 0;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (ready()) props.onConnect({ host: host(), token: token().trim() });
      }}
    >
      <ol class="list-none" aria-label={t('workConnections.steps')}>
        <SetupStep number={1} title={t('workConnections.gitlabStepToken')}>
          <p>{t('workConnections.gitlabStepTokenHelp')}</p>
          <div class="flex flex-col gap-1.5">
            <label for={hostId} class="text-xs font-medium text-ink">
              {t('workConnections.gitlabHost')}
            </label>
            <Input
              id={hostId}
              size="lg"
              inputMode="url"
              autocapitalize="off"
              autocomplete="off"
              spellcheck={false}
              value={host()}
              disabled={props.pending}
              onInput={(event) => setHost(event.currentTarget.value)}
            />
          </div>
          <Show
            when={origin()}
            fallback={
              <p class="text-xs text-ink-muted">
                {t('workConnections.gitlabHostInvalid')}
              </p>
            }
          >
            {(address) => (
              <SetupLink href={gitlabTokenPage(address())}>
                {t('workConnections.gitlabOpen')}
              </SetupLink>
            )}
          </Show>
        </SetupStep>
        <SetupStep number={2} title={t('workConnections.gitlabStepPaste')}>
          <div class="flex flex-col gap-1.5">
            <label for={tokenId} class="text-xs font-medium text-ink">
              {t('workConnections.gitlabToken')}
            </label>
            <SecretInput
              id={tokenId}
              aria-describedby={`${tokenId}-help`}
              aria-invalid={props.error ? true : undefined}
              size="lg"
              autocomplete="new-password"
              icon={<KeyIcon />}
              placeholder="glpat-…"
              value={token()}
              disabled={props.pending}
              onValueChange={setToken}
            />
            <p id={`${tokenId}-help`} class="text-xs text-ink-extra-muted">
              {t('workConnections.gitlabTokenHelp')}
            </p>
            <Show when={props.error}>
              <p class="text-sm text-failure" role="alert">
                {props.error}
              </p>
            </Show>
          </div>
          <div class="flex flex-wrap gap-2">
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={!ready()}
            >
              {props.pending
                ? t('workConnections.connecting')
                : t('workConnections.gitlabConnect')}
            </Button>
            <Show when={props.onCancel}>
              {(cancel) => (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={props.pending}
                  onClick={() => cancel()()}
                >
                  {t('common.cancel')}
                </Button>
              )}
            </Show>
          </div>
        </SetupStep>
      </ol>
    </form>
  );
}
