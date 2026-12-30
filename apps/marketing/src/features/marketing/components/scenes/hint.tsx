import { createSignal, For, type JSX, Show } from 'solid-js';
import { render } from 'solid-js/web';
import type { SiteIconName } from '../../core/site-links';
import { SiteIcon } from '../SiteIcon';
import { AgentMark, PEOPLE, type Person } from './people';

export type Hint = {
  title: string;
  /** One line under the title: a state, a time, an explanation. */
  note?: string;
  /** Whose face stands before the title. */
  who?: Person | 'agent';
  /** A dot on the face: here now, or away. */
  online?: boolean;
  icon?: SiteIconName;
  rows?: readonly (readonly [name: string, value: string])[];
  /** The first lines of a letter. */
  text?: string;
  /** What a file holds, drawn small. */
  picture?: () => JSX.Element;
  /** Buttons of the card. Keep the list outside the hint, so it stays the same. */
  actions?: readonly Action[];
};
export type Action = {
  icon: 'chat' | 'call';
  title: string;
};
type Source = string | Hint | (() => string | Hint);

/** The pointer rests this long before the first hint; the next come at once. */
const DELAY_MS = 260;
const NEXT_MS = 400;
/** A card with buttons stays this long, so the pointer can get to them. */
const REACH_MS = 260;
const EDGE_PX = 10;
const CONTROL = 'a, button, input, [role="slider"]';
/** These keep what they mean to a screen reader, such as a removed text. */
const OWN_ROLE = /^(LI|TR|TD|DEL|INS|MARK|TIME)$/;

const sources = new WeakMap<Element, Source>();
/** Panels take the focus once, for all of their hints. */
const panels = new WeakSet<Element>();

const read = (element: Element): Hint | undefined => {
  const source = sources.get(element);
  const value = typeof source === 'function' ? source() : source;
  return typeof value === 'string' ? { title: value } : value;
};
const nearest = (target: EventTarget | null) => {
  let element = target instanceof Element ? target : null;
  while (element && !sources.has(element)) element = element.parentElement;
  return element && !panels.has(element) ? element : null;
};

const [anchor, setAnchor] = createSignal<Element>();
let card: HTMLDivElement | undefined;
let stopFollowing: (() => void) | undefined;
let shownBy: 'mouse' | 'tap' | 'focus' = 'mouse';
let timer = 0;
let closedAt = Number.NEGATIVE_INFINITY;
/** A pressed control is in use: no hint until the pointer leaves it. */
let pressed: Element | null = null;
let lastPointer = 'mouse';

/** True while a hint is open inside `scene`, which then waits. */
export const isHinted = (scene: Element) => {
  const element = anchor();
  return element !== undefined && scene.contains(element);
};

/** The card only previews a conversation. No permissions or external calls. */
function ContactPreview(props: { actions: readonly Action[]; name: string }) {
  const [mode, setMode] = createSignal<Action['icon']>();
  return (
    <>
      <div class="rs-hint-actions">
        <For each={props.actions}>
          {(action) => (
            <button
              type="button"
              aria-pressed={mode() === action.icon}
              onClick={() =>
                setMode((current) =>
                  current === action.icon ? undefined : action.icon
                )
              }
            >
              <SiteIcon name={action.icon} size={13} />
              {action.title}
            </button>
          )}
        </For>
      </div>
      <div role="status">
        <Show when={mode() === 'chat'}>
          <p>
            <b>Демо чата</b>
            {props.name} · Когда обсудим задачу?
          </p>
          <p>Вы · Сегодня после обеда</p>
          <small>Пример переписки без отправки</small>
        </Show>
        <Show when={mode() === 'call'}>
          <p>
            <b>Демо звонка</b>Участники · Вы и {props.name}
          </p>
          <small>Камера и микрофон выключены. Вызов не выполняется.</small>
        </Show>
      </div>
    </>
  );
}

function HintCard(props: { hint: Hint }) {
  return (
    <>
      <Show when={props.hint.picture} keyed>
        {(picture) => picture()}
      </Show>
      <div class="rs-hint-head">
        <Show when={props.hint.who} keyed>
          {(who) => (
            <span
              class="rs-avatar"
              classList={{ 'rs-avatar-agent': who === 'agent' }}
              data-tone={who === 'agent' ? undefined : PEOPLE[who].tone}
              data-online={props.hint.online}
            >
              {who === 'agent' ? <AgentMark /> : PEOPLE[who].name[0]}
            </span>
          )}
        </Show>
        <Show when={props.hint.icon} keyed>
          {(icon) => <SiteIcon name={icon} size={15} />}
        </Show>
        <div>
          <b>{props.hint.title}</b>
          <Show when={props.hint.note}>
            <small>{props.hint.note}</small>
          </Show>
        </div>
      </div>
      <Show when={props.hint.text}>
        <p>{props.hint.text}</p>
      </Show>
      <Show when={props.hint.rows?.length}>
        <dl>
          <For each={props.hint.rows}>
            {([name, value]) => (
              <>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </>
            )}
          </For>
        </dl>
      </Show>
      <Show when={props.hint.actions}>
        {(actions) => (
          <ContactPreview name={props.hint.title} actions={actions()} />
        )}
      </Show>
    </>
  );
}

/** Above the element, or below it where there is no room, always on screen. */
function place(box: DOMRect) {
  if (!card) return;
  const { offsetWidth: width, offsetHeight: height } = card;
  const middle = box.left + box.width / 2 - width / 2;
  const x = Math.max(
    EDGE_PX,
    Math.min(document.documentElement.clientWidth - width - EDGE_PX, middle)
  );
  const above = box.top - height - 8;
  const y =
    above < EDGE_PX
      ? Math.min(window.innerHeight - height - EDGE_PX, box.bottom + 8)
      : above;
  card.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
}

/** Buttons of the open card, if it has any. */
const firstButton = () =>
  anchor() ? card?.querySelector<HTMLElement>('button') : undefined;
const inCard = (target: EventTarget | null) =>
  Boolean(card?.contains(target as Node | null));

function hide() {
  window.clearTimeout(timer);
  const element = anchor();
  if (!element) return;
  stopFollowing?.();
  stopFollowing = undefined;
  if (card?.contains(document.activeElement))
    (element as HTMLElement).focus({ preventScroll: true });
  element.removeAttribute('aria-describedby');
  setAnchor(undefined);
  card?.hidePopover?.();
  closedAt = performance.now();
}

function show(element: Element, by: typeof shownBy) {
  window.clearTimeout(timer);
  if (anchor() === element) return;
  if (!element.isConnected) return hide();
  if (!card) {
    card = document.createElement('div');
    card.id = 'rs-hint';
    card.className = 'rs-hint';
    // The top layer: no panel can clip the card.
    card.setAttribute('popover', 'manual');
    render(
      () => (
        <Show when={anchor()}>
          {(current) => (
            <Show when={read(current())}>
              {(hint) => <HintCard hint={hint()} />}
            </Show>
          )}
        </Show>
      ),
      card
    );
  }
  hide();
  shownBy = by;
  const parent = element.closest('.rx') ?? document.body;
  if (card.parentElement !== parent) parent.append(card);
  setAnchor(element);
  element.setAttribute('aria-describedby', card.id);
  card.setAttribute('role', firstButton() ? 'group' : 'tooltip');
  card.showPopover?.();
  let previous = element.getBoundingClientRect();
  place(previous);

  // Scroll, resize and layout shifts wake the card. Follow a moving part
  // frame by frame only until it comes to rest.
  let frame = 0;
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(follow);
  };
  const follow = () => {
    frame = 0;
    if (anchor() !== element) return;
    if (!element.isConnected || !isVisible(element)) return hide();
    const box = element.getBoundingClientRect();
    if (
      box.bottom <= 0 ||
      box.top >= window.innerHeight ||
      box.right <= 0 ||
      box.left >= document.documentElement.clientWidth
    )
      return hide();
    place(box);
    if (
      box.left !== previous.left ||
      box.top !== previous.top ||
      box.width !== previous.width ||
      box.height !== previous.height
    )
      schedule();
    previous = box;
  };
  // The first placement above is synchronous. Track scroll and resize even
  // while the optional layout-shift observer loads or if it can't be fetched.
  const listeners = new AbortController();
  const signal = listeners.signal;
  window.addEventListener('scroll', schedule, { capture: true, signal });
  window.addEventListener('resize', schedule, { signal });
  let stop: (() => void) | undefined;
  const watchLayout = async (panel: HTMLDivElement) => {
    try {
      const { autoUpdate } = await import('@floating-ui/dom');
      if (signal.aborted) return;
      stop = autoUpdate(element, panel, schedule);
      listeners.abort();
    } catch {
      // The native listeners remain active until the hint closes.
    }
  };
  void watchLayout(card);
  stopFollowing = () => {
    listeners.abort();
    stop?.();
    cancelAnimationFrame(frame);
  };
}

const isVisible = (element: Element) =>
  element.checkVisibility?.({ visibilityProperty: true }) ?? true;

/** Left and right walk through what a panel shows at the moment. */
function walk(event: KeyboardEvent) {
  const from = event.target as HTMLElement;
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!step || !(panels.has(from) || from.dataset.hint === 'part')) return;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const parts = [
    ...(from
      .closest('.rs-panel')
      ?.querySelectorAll<HTMLElement>('[data-hint="part"]') ?? []),
  ].filter(isVisible);
  const next = panels.has(from)
    ? parts.at(step > 0 ? 0 : -1)
    : parts[parts.indexOf(from) + step];
  event.preventDefault();
  next?.focus({ preventScroll: false });
}

let listening = false;
/** One set of listeners for all scenes of all pages. */
function listen() {
  if (listening) return;
  listening = true;
  document.addEventListener('pointerover', (event) => {
    if (event.pointerType !== 'mouse' || event.buttons) return;
    if (inCard(event.target)) return window.clearTimeout(timer);
    if (pressed?.contains(event.target as Node)) return;
    pressed = null;
    const element = nearest(event.target);
    if (element && element === anchor()) return window.clearTimeout(timer);
    const isReachable = shownBy === 'mouse' && Boolean(firstButton());
    if (!element) {
      window.clearTimeout(timer);
      if (isReachable) timer = window.setTimeout(hide, REACH_MS);
      else if (shownBy === 'mouse') hide();
      return;
    }
    const soon = anchor() || performance.now() - closedAt < NEXT_MS;
    if (shownBy === 'mouse' && !isReachable) hide();
    window.clearTimeout(timer);
    timer = window.setTimeout(
      () => show(element, 'mouse'),
      soon && !isReachable ? 40 : DELAY_MS
    );
  });
  document.documentElement.addEventListener('pointerleave', () => {
    if (shownBy === 'mouse') hide();
  });
  document.addEventListener(
    'pointerdown',
    (event) => {
      lastPointer = event.pointerType;
      if (inCard(event.target)) return;
      const element = nearest(event.target);
      if (event.pointerType !== 'mouse') {
        // Safari on a phone sends no click from plain text of the page.
        if (!element) hide();
        return;
      }
      pressed = element?.closest(CONTROL) ?? null;
      if (!element || pressed) hide();
    },
    true
  );
  document.addEventListener('click', (event) => {
    // A press of a key also arrives here, as a click without a pointer.
    if (lastPointer === 'mouse' || event.detail === 0) return;
    if (inCard(event.target)) return;
    const element = nearest(event.target);
    const isLabel = element?.closest(CONTROL) && !read(element)?.note;
    if (!element || isLabel || element === anchor() || !isVisible(element))
      hide();
    else show(element, 'tap');
  });
  document.addEventListener('focusin', (event) => {
    const element = event.target as Element;
    if (sources.has(element) && element.matches(':focus-visible'))
      show(element, 'focus');
  });
  document.addEventListener('focusout', (event) => {
    const next = event.relatedTarget;
    if (inCard(next) || (inCard(event.target) && next === anchor())) return;
    if (shownBy === 'focus') hide();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') return hide();
    const part = anchor() === event.target && firstButton();
    if (event.key !== 'Enter' || !part) return walk(event);
    event.preventDefault();
    part.focus();
  });
  document.addEventListener(
    'scroll',
    () => {
      if (shownBy !== 'focus') hide();
    },
    { capture: true, passive: true }
  );
}

/** Makes a part that is not a control reachable from its panel. */
function settle(element: HTMLElement, title: string | undefined) {
  if (!element.isConnected) return;
  element.dataset.hint = 'part';
  if (element.closest(`${CONTROL}, [aria-hidden="true"]`)) {
    element.dataset.hint = 'inside';
    return;
  }
  element.tabIndex = -1;
  if (!OWN_ROLE.test(element.tagName)) {
    element.setAttribute('role', 'group');
    if (title) element.setAttribute('aria-label', title);
  }
  const panel = element.closest<HTMLElement>('.rs-panel');
  if (!panel || panels.has(panel)) return;
  panels.add(panel);
  sources.set(panel, 'Стрелки влево и вправо показывают подробности');
  panel.tabIndex = 0;
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Пример работы в Rox');
}

/**
 * What the app shows when the pointer rests on this element. Use it as `ref`.
 *
 * The same card opens on keyboard focus and on a tap. A string is a short
 * label. The prerendered page carries none of it, so hints add no HTML.
 */
export function hint(source: Source) {
  return (element: Element) => {
    sources.set(element, source);
    listen();
    // The element gets its place in the page after this call.
    queueMicrotask(() => settle(element as HTMLElement, read(element)?.title));
  };
}
