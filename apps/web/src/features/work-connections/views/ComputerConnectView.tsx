import { CodexHarness } from '@app/features/settings/codex/views/CodexHarness';
import { SettingsCard } from '@app/features/settings/primitives';
import { RuntimePairingPage } from '@app/features/settings/RuntimePairingPage';
import { t } from '@app/lib/i18n';
import { useCodexAgentsAccess } from '@core/codex/flag';
import { useSettingsState } from '@core/constant/SettingsState';
import { createSignal, Show } from 'solid-js';
import {
  type ComputerAgent,
  ComputerSteps,
} from '../components/computer-steps';
import { ConnectionPage } from './connection-page';

/** Connects an agent that runs on the person's own computer. */
export function ComputerConnectView(props: {
  agent: ComputerAgent;
  computers: number | undefined;
  onBack: () => void;
}) {
  const { openSettings } = useSettingsState();
  const codexAccess = useCodexAgentsAccess();
  const [linking, setLinking] = createSignal(false);
  const inCloud = () => props.agent === 'codex' && codexAccess();
  const steps = () => (
    <ComputerSteps
      agent={props.agent}
      computers={props.computers}
      onLink={() => setLinking(true)}
      onManage={() => openSettings('Harness')}
    />
  );
  return (
    <Show
      when={!linking()}
      fallback={<RuntimePairingPage onClose={() => setLinking(false)} />}
    >
      <ConnectionPage id={props.agent} onBack={props.onBack}>
        <Show when={inCloud()} fallback={steps()}>
          <div class="flex flex-col gap-6">
            <section class="flex flex-col gap-2">
              <h2 class="text-sm font-medium text-ink">
                {t('workConnections.codexCloud')}
              </h2>
              <SettingsCard class="-mx-6" inset="wide">
                <CodexHarness />
              </SettingsCard>
            </section>
            <section class="flex flex-col gap-4 border-t border-edge-muted pt-6">
              <h2 class="text-sm font-medium text-ink">
                {t('workConnections.codexComputer')}
              </h2>
              {steps()}
            </section>
          </div>
        </Show>
      </ConnectionPage>
    </Show>
  );
}
