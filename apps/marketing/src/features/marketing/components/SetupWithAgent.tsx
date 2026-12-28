import AntigravityMark from '@icon/antigravity-color.svg';
import GrokMark from '@icon/grok.svg';
import OpenAiMark from '@icon/openai.svg';
import Check from '@icon/system/regular/check.svg';
import ClaudeMark from '@icon/wide-claude.svg';
import Warning from '@phosphor/warning.svg';
import { createSignal, For, Match, onCleanup, Switch } from 'solid-js';
import { SDK_AGENT_PROMPT } from '../core/sdk-agent-prompt';
import './setup-with-agent.css';

const AGENTS = [
  { id: 'openai', Mark: OpenAiMark },
  { id: 'claude', Mark: ClaudeMark },
  { id: 'grok', Mark: GrokMark },
  { id: 'antigravity', Mark: AntigravityMark },
];

type Outcome = 'copied' | 'failed';

/** Copies the prompt; `outcome` is what the notice in the corner says. */
export function createPromptCopy() {
  const [outcome, setOutcome] = createSignal<Outcome>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  const copy = async () => {
    clearTimeout(timer);
    // A second press announces the result again.
    setOutcome(undefined);
    try {
      await navigator.clipboard.writeText(SDK_AGENT_PROMPT);
      setOutcome('copied');
    } catch (error) {
      console.error('Unable to copy the SDK prompt', error);
      setOutcome('failed');
    }
    timer = setTimeout(() => setOutcome(undefined), 7000);
  };
  return { outcome, copy };
}

export function SetupWithAgentButton(props: { onPress: () => void }) {
  return (
    <button
      type="button"
      class="rx-button rx-button-big rx-button-line rx-agents"
      aria-label="Настроить с помощью OpenAI, Claude, Grok или Antigravity: скопировать промпт"
      onClick={() => props.onPress()}
    >
      Настроить с помощью
      <span class="rx-agents-marks" aria-hidden="true">
        <For each={AGENTS}>
          {({ id, Mark }) => (
            <span data-agent={id}>
              <Mark width="14" height="14" />
            </span>
          )}
        </For>
      </span>
    </button>
  );
}

/** Stands in the page before the press, so that screen readers announce it. */
export function PromptNotice(props: { outcome: Outcome | undefined }) {
  return (
    <div class="rx-notice" role="status">
      <Switch>
        <Match when={props.outcome === 'copied'}>
          <p>
            <Check width="18" height="18" aria-hidden="true" />
            Промпт успешно скопирован в буфер обмена, можете отправить его
            вашему агенту для автоматической настройки
          </p>
        </Match>
        <Match when={props.outcome === 'failed'}>
          <p data-failed>
            <Warning width="18" height="18" aria-hidden="true" />
            Не удалось скопировать промпт. Откройте его текст на этой странице и
            скопируйте вручную
          </p>
        </Match>
      </Switch>
    </div>
  );
}
