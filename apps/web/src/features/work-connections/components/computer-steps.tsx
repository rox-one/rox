import {
  SetupCommand,
  SetupStep,
} from '@app/features/settings/components/runtime-setup-steps';
import { t } from '@app/lib/i18n';
import { Button } from '@ui';
import { Show } from 'solid-js';
import { match } from 'ts-pattern';

/** An agent program a person runs on their own computer. */
export type ComputerAgent = 'claude-code' | 'codex' | 'other-agents';

/** The command `roxd setup-mcp` adds to the agent. */
const SESSION_COMMAND: Record<ComputerAgent, string> = {
  'claude-code': '/macro-rc',
  codex: '/prompts:macro-rc',
  'other-agents': '/macro-rc',
};

/** Two steps: link the computer, then bring a session into Rox. */
export function ComputerSteps(props: {
  agent: ComputerAgent;
  /** How many computers are linked; undefined while it is not known. */
  computers: number | undefined;
  onLink: () => void;
  onManage: () => void;
}) {
  const linked = () => (props.computers ?? 0) > 0;
  return (
    <ol class="list-none" aria-label={t('workConnections.steps')}>
      <SetupStep
        number={1}
        title={t('workConnections.stepComputer')}
        done={linked()}
      >
        <p>
          {linked()
            ? t('workConnections.stepComputerDone', {
                count: props.computers ?? 0,
              })
            : t('workConnections.stepComputerHelp')}
        </p>
        <div class="flex flex-wrap gap-2">
          <Button
            variant={linked() ? 'secondary' : 'primary'}
            size="sm"
            onClick={() => props.onLink()}
          >
            {linked()
              ? t('workConnections.linkAnother')
              : t('workConnections.linkComputer')}
          </Button>
          <Show when={linked()}>
            <Button variant="ghost" size="sm" onClick={() => props.onManage()}>
              {t('workConnections.manageComputers')}
            </Button>
          </Show>
        </div>
      </SetupStep>
      <SetupStep number={2} title={t('workConnections.stepSession')}>
        <p>
          {match(props.agent)
            .with('claude-code', () =>
              t('workConnections.stepSessionHelp', { agent: 'Claude Code' })
            )
            .with('codex', () =>
              t('workConnections.stepSessionHelp', { agent: 'Codex' })
            )
            .with('other-agents', () => t('workConnections.stepSessionOther'))
            .exhaustive()}
        </p>
        <SetupCommand prompt=">" command={SESSION_COMMAND[props.agent]} />
      </SetupStep>
    </ol>
  );
}
