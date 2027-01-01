import { t } from '@app/lib/i18n';
import { toast } from '@core/component/Toast/Toast';
import { fireAndForget } from '@core/util/fireAndForget';
import { ThrownResultError } from '@core/util/result';
import { useConnectGitlab, useDisconnectGitlab } from '@queries/auth/gitlab';
import { confirmDialog } from '@ui';
import { Skeleton } from '@ui/components/Skeleton';
import { createSignal, Match, Switch } from 'solid-js';
import { match, P } from 'ts-pattern';
import { GitlabAccount, GitlabSteps } from '../components/gitlab-steps';
import { useGitlabAccount } from '../queries/use-gitlab-work';
import { ConnectionPage } from './connection-page';

/** What to do about a refused connection. */
function gitlabFailure(error: unknown): string {
  const code =
    error instanceof ThrownResultError ? error.errors[0]?.code : undefined;
  return match(code)
    .with('invalid_host', () => t('workConnections.gitlabErrorHost'))
    .with('not_gitlab', () => t('workConnections.gitlabErrorNotGitlab'))
    .with(P.union('malformed_token', 'token_refused'), () =>
      t('workConnections.gitlabErrorToken')
    )
    .with('missing_scope', () => t('workConnections.gitlabErrorScope'))
    .otherwise(() => t('workConnections.gitlabErrorOther'));
}

/** Connects GitLab by an access token that can only read. */
export function GitlabConnectView(props: { onBack: () => void }) {
  const gitlab = useGitlabAccount();
  const connect = useConnectGitlab();
  const disconnect = useDisconnectGitlab();
  const [replacing, setReplacing] = createSignal(false);
  const [error, setError] = createSignal<string>();

  const save = async (request: { host: string; token: string }) => {
    setError(undefined);
    try {
      await connect.mutateAsync(request);
      setReplacing(false);
      toast.success(t('workConnections.gitlabConnected'));
    } catch (failure) {
      setError(gitlabFailure(failure));
    }
  };

  const forget = async () => {
    const confirmed = await confirmDialog({
      title: t('workConnections.gitlabDisconnectTitle'),
      body: t('workConnections.gitlabDisconnectBody'),
      confirmLabel: t('workConnections.disconnect'),
      tone: 'danger',
    });
    if (!confirmed || disconnect.isPending) return;
    try {
      await disconnect.mutateAsync();
    } catch {
      toast.failure(t('workConnections.gitlabDisconnectFailed'));
    }
  };

  const steps = (host?: string) => (
    <GitlabSteps
      host={host}
      pending={connect.isPending}
      error={error()}
      onConnect={(request) => fireAndForget(save(request), 'gitlab-connect')}
      onCancel={
        host
          ? () => {
              setError(undefined);
              setReplacing(false);
            }
          : undefined
      }
    />
  );

  return (
    <ConnectionPage id="gitlab" onBack={props.onBack}>
      <Switch
        fallback={
          <Skeleton.Root label={t('workConnections.statusUnknown')}>
            <Skeleton.Text lines={2} size="sm" widths={['1/3', '1/2']} />
          </Skeleton.Root>
        }
      >
        <Match when={gitlab.failed()}>
          <p class="text-sm text-ink-muted" role="alert">
            {t('workConnections.loadFailed')}
          </p>
        </Match>
        <Match when={gitlab.connection() === null}>{steps()}</Match>
        <Match when={gitlab.connection()}>
          {(connection) => (
            <Switch
              fallback={
                <GitlabAccount
                  account={{
                    host: connection().host,
                    username: connection().username,
                    tokenExpiresOn: connection().tokenExpiresOn ?? undefined,
                    refused: gitlab.refused(),
                  }}
                  pending={disconnect.isPending}
                  onReplace={() => setReplacing(true)}
                  onDisconnect={() => fireAndForget(forget(), 'gitlab-connect')}
                />
              }
            >
              <Match when={replacing()}>{steps(connection().host)}</Match>
            </Switch>
          )}
        </Match>
      </Switch>
    </ConnectionPage>
  );
}
