import {
  SetupLink,
  SetupStep,
} from '@app/features/settings/components/runtime-setup-steps';
import { t } from '@app/lib/i18n';
import { Button } from '@ui';
import { Show } from 'solid-js';
import type { WorkConnection } from '../core/work';

/** Two steps: link the account, then choose the repositories. */
export function GithubSteps(props: {
  connection: WorkConnection;
  installUrl: string;
  pending: boolean;
  onSignIn: () => void;
  onManage: () => void;
}) {
  const linked = () => props.connection.state === 'connected';
  const repositories = () => props.connection.units ?? 0;
  return (
    <ol class="list-none" aria-label={t('workConnections.steps')}>
      <SetupStep
        number={1}
        title={t('workConnections.githubStepAccount')}
        done={linked()}
      >
        <Show
          when={linked()}
          fallback={
            <>
              <p>
                {props.connection.state === 'attention'
                  ? t('workConnections.githubExpired')
                  : t('workConnections.githubStepAccountHelp')}
              </p>
              <Button
                variant="primary"
                size="sm"
                class="self-start"
                disabled={props.pending}
                onClick={() => props.onSignIn()}
              >
                {t('workConnections.githubSignIn')}
              </Button>
            </>
          }
        >
          <p class="ph-no-capture break-words">
            {props.connection.account
              ? t('workConnections.githubLinked', {
                  account: `@${props.connection.account}`,
                })
              : t('workConnections.statusConnected')}
          </p>
        </Show>
      </SetupStep>
      <SetupStep
        number={2}
        title={t('workConnections.githubStepRepositories')}
        done={linked() && repositories() > 0}
      >
        <p>
          {linked() && repositories() > 0
            ? t('workConnections.repositories', { count: repositories() })
            : t('workConnections.githubStepRepositoriesHelp')}
        </p>
        <Show when={linked()}>
          <div class="flex flex-wrap items-center gap-2">
            <SetupLink href={props.installUrl}>
              {t('workConnections.githubChoose')}
            </SetupLink>
            <Button variant="ghost" size="sm" onClick={() => props.onManage()}>
              {t('workConnections.githubManage')}
            </Button>
          </div>
        </Show>
      </SetupStep>
    </ol>
  );
}
