import AmpLogo from '@assets/icons/agent-amp.svg';
import ClaudeCodeLogo from '@assets/icons/agent-claudecode.svg';
import CodexLogo from '@assets/icons/agent-codex.svg';
import CursorLogo from '@assets/icons/agent-cursor.svg';
import OpenCodeLogo from '@assets/icons/agent-opencode.svg';
import { For, Show } from 'solid-js';
import { OPEN } from '../../core/availability';
import { hint } from './hint';

/** Agents a person already has. They work through RoxD on a computer. */
export const OWN = {
  claude: { name: 'Claude Code', Logo: ClaudeCodeLogo },
  codex: { name: 'Codex', Logo: CodexLogo },
  cursor: { name: 'Cursor', Logo: CursorLogo },
  amp: { name: 'Amp', Logo: AmpLogo },
  opencode: { name: 'OpenCode', Logo: OpenCodeLogo },
} as const;
export type OwnAgent = keyof typeof OWN;
export const OWN_IDS = Object.keys(OWN) as OwnAgent[];

const NOTE = OPEN.roxd
  ? 'Работает в Rox по протоколу ACP через RoxD на вашем компьютере'
  : 'Подключение через RoxD на вашем компьютере, скоро';

export function OwnLogo(props: { id: OwnAgent; size?: number }) {
  const { Logo } = OWN[props.id];
  return (
    <Logo
      width={props.size ?? 14}
      height={props.size ?? 14}
      aria-hidden="true"
    />
  );
}

/** The name of an own agent with its logo. */
export function OwnName(props: { id: OwnAgent; class?: string }) {
  return (
    <span
      class={props.class ?? 'rs-own-agent'}
      ref={hint({ title: OWN[props.id].name, note: NOTE })}
    >
      <OwnLogo id={props.id} />
      {OWN[props.id].name}
    </span>
  );
}

/** The line under every scene of agents: bring those you already have. */
export function OwnRow() {
  return (
    <div class="rs-note rs-own">
      <span>Подключайте и своих агентов:</span>
      <For each={OWN_IDS}>{(id) => <OwnName id={id} />}</For>
      <span>и других</span>
      <Show when={!OPEN.roxd}>
        <span class="rx-soon">Скоро</span>
      </Show>
    </div>
  );
}
