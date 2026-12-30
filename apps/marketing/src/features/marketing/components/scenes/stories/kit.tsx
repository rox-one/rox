import {
  type Accessor,
  createEffect,
  For,
  type JSX,
  on,
  type ParentProps,
  Show,
} from 'solid-js';
import type { SiteIconName } from '../../../core/site-links';
import { isCalm } from '../../../primitives/motion';
import { SiteIcon } from '../../SiteIcon';
import { createScene } from '../createScene';
import { type Hint, hint } from '../hint';
import { AgentAvatar, Avatar, Fold, PEOPLE, type Person, Tick } from '../parts';
import './stories.css';

export type Author = Person | 'agent';
export const nameOf = (who: Author) =>
  who === 'agent' ? 'Агент Rox' : PEOPLE[who].name;

/** True from the given beat of the story on. */
export type At = (beat: number) => boolean;

/**
 * One short situation told in beats. The last beat is the finished picture.
 * `children` runs once and reads the beat through `at`.
 */
export function Story(props: {
  icon?: SiteIconName;
  title?: string;
  note?: string;
  /** Works in Rox later. */
  soon?: boolean;
  beats: number;
  class?: string;
  foot?: JSX.Element;
  children: (at: At, beat: Accessor<number>) => JSX.Element;
}) {
  const scene = createScene({
    steps: props.beats + 1,
    rest: props.beats,
    interval: 1200,
  });
  return (
    <div class={`rs-panel rs-story ${props.class ?? ''}`} ref={scene.ref}>
      <Show when={props.title}>
        <p class="rs-head">
          <Show when={props.icon} keyed>
            {(icon) => <SiteIcon name={icon} size={15} />}
          </Show>
          <b>{props.title}</b>
          <small>{props.note}</small>
          <Show when={props.soon}>
            <span class="rx-soon">Скоро</span>
          </Show>
        </p>
      </Show>
      <div class="rs-story-body">
        {props.children((beat) => scene.step() >= beat, scene.step)}
      </div>
      {props.foot}
    </div>
  );
}

export function Face(props: { who: Author; doing?: string }) {
  return (
    <Show
      when={props.who !== 'agent' && props.who}
      fallback={<AgentAvatar doing={props.doing} />}
    >
      {(person) => <Avatar person={person()} doing={props.doing} />}
    </Show>
  );
}

/** What somebody says. The visitor's own words stand on the right. */
export function Say(props: { who: Author; text: JSX.Element; mine?: boolean }) {
  return (
    <div class="rs-say" data-mine={props.mine}>
      <Show when={!props.mine}>
        <Face who={props.who} doing="пишет" />
      </Show>
      <p
        ref={hint(() => ({
          who: props.who,
          title: props.mine ? 'Ваше сообщение' : nameOf(props.who),
          note: 'Сегодня в 10:42',
        }))}
      >
        {props.text}
      </p>
    </div>
  );
}

/** A step of work with a tick that draws itself. */
export function Step(props: ParentProps<{ on: boolean; done: boolean }>) {
  return (
    <Fold open={props.on}>
      <span
        class="rs-agent-step"
        ref={hint(() => ({
          title: props.done ? 'Готово' : 'Выполняется',
        }))}
      >
        <Tick on={props.done} />
        <span>{props.children}</span>
      </span>
    </Fold>
  );
}

/** An object of Rox: a document, a task, a card of a client. */
export function Thing(props: {
  icon: SiteIconName;
  title: string;
  note?: string;
  rows?: Hint['rows'];
}) {
  return (
    <span
      class="rs-object"
      ref={hint(() => ({
        icon: props.icon,
        title: props.title,
        note: props.note,
        rows: props.rows,
      }))}
    >
      <SiteIcon name={props.icon} size={14} />
      <b>{props.title}</b>
      <Show when={props.note}>
        <small>{props.note}</small>
      </Show>
    </span>
  );
}

/** A row of a list: who or what, a name, a quiet word, something at the end. */
export function Line(
  props: ParentProps<{
    icon?: SiteIconName;
    who?: Author;
    title: string;
    note?: string;
    lit?: boolean;
    rows?: Hint['rows'];
  }>
) {
  return (
    <div
      class="rs-item"
      data-lit={props.lit}
      ref={hint(() => ({
        icon: props.icon,
        who: props.who,
        title: props.title,
        note: props.note,
        rows: props.rows,
      }))}
    >
      <Show when={props.who} keyed>
        {(who) => <Face who={who} />}
      </Show>
      <Show when={props.icon} keyed>
        {(icon) => <SiteIcon name={icon} size={14} />}
      </Show>
      <span class="rs-item-text">
        <b>{props.title}</b> <small>{props.note}</small>
      </span>
      {props.children}
    </div>
  );
}

/** A short word on a tint of its tone. */
export function Tag(props: { tone: string; text: string }) {
  return (
    <span class="rs-tag" data-tone={props.tone}>
      {props.text}
    </span>
  );
}

/** Text that comes in word by word. Readers get it whole. */
export function Typed(props: { text: string; on: boolean }) {
  return (
    <span class="rs-typed" data-on={props.on}>
      <For each={props.text.split(' ')}>
        {(word, index) => <i style={{ '--i': index() }}>{word} </i>}
      </For>
    </span>
  );
}

/** A thin bar that fills up to `value` percent. */
export function Bar(props: { value: number; tone?: string }) {
  return (
    <span class="rs-gauge" data-tone={props.tone ?? 'blue'}>
      <i style={{ transform: `scaleX(${props.value / 100})` }} />
    </span>
  );
}

/** A button of the drawing that the story presses by itself. */
export function Press(props: {
  text: string;
  done?: string;
  on: boolean;
  about?: string;
}) {
  let button!: HTMLSpanElement;
  createEffect(
    on(
      () => props.on,
      (pressed) => {
        if (pressed && !isCalm())
          button.animate?.(
            { scale: [1, 0.92, 1] },
            { duration: 320, easing: 'ease-out' }
          );
      },
      { defer: true }
    )
  );
  return (
    <span
      class="rs-press"
      data-on={props.on}
      ref={(element) => {
        button = element;
        hint(() => props.about ?? props.text)(element);
      }}
    >
      {props.on ? (props.done ?? props.text) : props.text}
    </span>
  );
}
