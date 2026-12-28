import { For, type JSX, type ParentProps } from 'solid-js';

/** Invented people. The same four appear in every scene. */
export const PEOPLE = {
  anna: { name: 'Анна', tone: 'blue' },
  mark: { name: 'Марк', tone: 'green' },
  lena: { name: 'Лена', tone: 'violet' },
  oleg: { name: 'Олег', tone: 'orange' },
} as const;
export type Person = keyof typeof PEOPLE;

export function Avatar(props: { person: Person }) {
  return (
    <span class="rs-avatar" data-tone={PEOPLE[props.person].tone}>
      {PEOPLE[props.person].name[0]}
    </span>
  );
}

/** The agent's avatar: the app icon, still. */
export function AgentAvatar() {
  return (
    <span class="rs-avatar rs-avatar-agent">
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M6 18V6h8.5a3.4 3.4 0 0 1 0 6.8H6m6.8 0L18 18"
          stroke="currentColor"
          stroke-width="2.4"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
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
  options: readonly { id: T; title: JSX.Element }[];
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
          >
            {option.title}
          </button>
        )}
      </For>
    </fieldset>
  );
}
