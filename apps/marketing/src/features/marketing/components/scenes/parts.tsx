import { For, type JSX, type ParentProps } from 'solid-js';
import { type Action, hint } from './hint';
import { AgentMark, PEOPLE, type Person } from './people';

export { AgentMark, PEOPLE, type Person };

const PERSON_ACTIONS: readonly Action[] = [
  { icon: 'chat', title: 'Написать', done: 'Чат открыт' },
  { icon: 'call', title: 'Позвонить', done: 'Вызов идёт' },
];

/** A person's face. The hint says whether they are here and what they do, and
    offers to write or call. */
export function Avatar(props: {
  person: Person;
  /** What the person does right now, in lower case. */
  doing?: string;
  /** When they were here last; without it they are online. */
  away?: string;
}) {
  return (
    <span
      class="rs-avatar"
      data-tone={PEOPLE[props.person].tone}
      ref={hint(() => ({
        who: props.person,
        title: PEOPLE[props.person].name,
        online: !props.away,
        note: props.away ?? ['В сети', props.doing].filter(Boolean).join(', '),
        actions: PERSON_ACTIONS,
      }))}
    >
      {PEOPLE[props.person].name[0]}
    </span>
  );
}

/** The agent's face. */
export function AgentAvatar(props: { doing?: string }) {
  return (
    <span
      class="rs-avatar rs-avatar-agent"
      ref={hint(() => ({
        who: 'agent',
        title: 'Агент',
        online: true,
        note: props.doing ?? 'Работает рядом с командой',
      }))}
    >
      <AgentMark />
    </span>
  );
}

/** A tick that draws itself when `on` turns true. */
export function Tick(props: { on: boolean }) {
  return (
    <svg
      class="rs-tick"
      data-on={props.on}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path d="m4 8.4 2.7 2.8L12 5.4" pathLength="1" />
    </svg>
  );
}

/** Part of a scene that folds away without leaving the page. */
export function Fold(props: ParentProps<{ open: boolean; class?: string }>) {
  return (
    <div class={`rs-fold ${props.class ?? ''}`} data-open={props.open}>
      <div>{props.children}</div>
    </div>
  );
}

/** Buttons that pick one of the scene's views. */
export function Pills<T extends string>(props: {
  label: string;
  options: readonly { id: T; title: JSX.Element; about?: string }[];
  value: T;
  onPick: (id: T) => void;
}) {
  return (
    <fieldset class="rs-pills">
      <legend class="rx-sr-only">{props.label}</legend>
      <For each={props.options}>
        {(option) => (
          <button
            type="button"
            aria-pressed={props.value === option.id}
            onClick={() => props.onPick(option.id)}
            ref={option.about ? hint(option.about) : undefined}
          >
            {option.title}
          </button>
        )}
      </For>
    </fieldset>
  );
}
