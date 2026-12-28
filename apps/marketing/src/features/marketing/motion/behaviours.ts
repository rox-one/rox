import { isCalm, type SpringEngine } from './engines';

/**
 * Colour spreads over a card from a point and fades: the card answers without
 * leaving its place. The styles are in views/inner-pages.css.
 */
export function wash(card: HTMLElement, x = '12%', y = '0%') {
  clearTimeout(washing.get(card));
  card.style.setProperty('--wash-x', x);
  card.style.setProperty('--wash-y', y);
  card.removeAttribute('data-wash');
  // Read, so that the same animation starts once more.
  void card.offsetWidth;
  card.setAttribute('data-wash', '');
  washing.set(
    card,
    setTimeout(() => card.removeAttribute('data-wash'), WASH_MS)
  );
}
const washing = new WeakMap<Element, ReturnType<typeof setTimeout>>();
/** The colour and the lines drawn on a card are over by then. */
const WASH_MS = 1600;

const washed = new WeakSet<Element>();

/** Cards take their colour in turn, each when it is first scrolled to. */
export function washWhenSeen(cards: Iterable<HTMLElement>) {
  if (typeof IntersectionObserver === 'undefined') return () => {};
  const waiting = new Set<ReturnType<typeof setTimeout>>();
  const seen = new IntersectionObserver(
    (entries) => {
      let order = 0;
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        seen.unobserve(target);
        washed.add(target);
        const timer = setTimeout(() => {
          waiting.delete(timer);
          wash(target as HTMLElement);
        }, order++ * 70);
        waiting.add(timer);
      }
    },
    { threshold: 0.3 }
  );
  for (const card of cards) if (!washed.has(card)) seen.observe(card);
  return () => {
    seen.disconnect();
    for (const timer of waiting) clearTimeout(timer);
  };
}

/** A press on a card spreads colour from the place that was pressed. */
export function washOnPress(root: HTMLElement) {
  const press = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) return;
    const card = event.target.closest<HTMLElement>(
      '.rx-card, .rx-cost, .plugins-cards a'
    );
    if (!card) return;
    // A press on the keyboard has no place of its own.
    if (!event.detail) return wash(card);
    const box = card.getBoundingClientRect();
    wash(card, `${event.clientX - box.left}px`, `${event.clientY - box.top}px`);
  };
  root.addEventListener('click', press);
  return () => root.removeEventListener('click', press);
}

const SPRING = { type: 'spring', stiffness: 190, damping: 24 } as const;

/**
 * Parts marked `data-rise` come up when they are scrolled to, neighbours one
 * after another. What is on screen at the start stays as it is: hiding it
 * first would make the page show later. Less motion keeps the fade and the
 * colour that spreads over a card.
 */
export function riseIntoView(
  root: HTMLElement,
  { animate, inView }: SpringEngine
) {
  const parts = [...root.querySelectorAll<HTMLElement>('[data-rise]')].filter(
    (part) => part.getBoundingClientRect().top > window.innerHeight
  );
  const stops = parts.map((part) => {
    const order = part.parentElement
      ? [...part.parentElement.children].indexOf(part)
      : 0;
    part.style.opacity = '0';
    return inView(
      part,
      () => {
        const delay = (order % 4) * 0.07;
        setTimeout(() => wash(part), delay * 1000);
        const from = isCalm() ? {} : { y: [36, 0], scale: [0.975, 1] };
        animate(part, { opacity: [0, 1], ...from }, { ...SPRING, delay }).then(
          () => {
            // A leftover transform would pin what is `fixed` inside.
            part.style.transform = '';
          }
        );
      },
      { margin: '0px 0px -8% 0px' }
    );
  });
  return () => {
    for (const stop of stops) stop();
    for (const part of parts) part.style.opacity = '';
  };
}

/**
 * The opening of a page gives way to its example: the texts sink and fade, the
 * example leans back when it leaves. Both start from their resting state, so
 * nothing jumps when the library arrives. Less motion keeps only the fading.
 */
export function giveWay(
  { hero, stage }: { hero?: HTMLElement | null; stage?: HTMLElement | null },
  { animate, scroll }: SpringEngine
) {
  const container = document.getElementById('app-scroll-root');
  if (!container || container.clientWidth < 768) return () => {};
  const calm = isCalm();
  const stops: (() => void)[] = [];
  if (hero)
    stops.push(
      scroll(
        animate(
          hero,
          calm
            ? { opacity: [1, 0.15] }
            : { y: [0, 70], opacity: [1, 0.15], scale: [1, 0.96] },
          { ease: 'linear' }
        ),
        { container, target: hero, offset: ['start start', 'end start'] }
      )
    );
  if (stage && !calm) {
    // The turn needs a depth to turn in.
    if (stage.parentElement) stage.parentElement.style.perspective = '1400px';
    stops.push(
      scroll(
        animate(
          stage,
          { rotateX: [0, -7], scale: [1, 0.95] },
          { ease: 'linear' }
        ),
        { container, target: stage, offset: ['end 0.55', 'end start'] }
      )
    );
  }
  return () => {
    for (const stop of stops) stop();
  };
}

/** Buttons lean a little towards the pointer and spring back. */
export function pullToPointer(root: HTMLElement, { animate }: SpringEngine) {
  if (isCalm() || !window.matchMedia('(hover: hover)').matches)
    return () => {};
  const buttons = [
    ...root.querySelectorAll<HTMLElement>(
      '.rx-hero-actions a, .rx-end .rx-button'
    ),
  ];
  const move = (event: PointerEvent) => {
    const button = event.currentTarget as HTMLElement;
    const box = button.getBoundingClientRect();
    animate(
      button,
      {
        x: (event.clientX - box.left - box.width / 2) * 0.12,
        y: (event.clientY - box.top - box.height / 2) * 0.22,
      },
      { type: 'spring', stiffness: 260, damping: 18 }
    );
  };
  const leave = (event: PointerEvent) =>
    animate(
      event.currentTarget as HTMLElement,
      { x: 0, y: 0 },
      { type: 'spring', stiffness: 240, damping: 11 }
    );
  for (const button of buttons) {
    button.addEventListener('pointermove', move);
    button.addEventListener('pointerleave', leave);
  }
  return () => {
    for (const button of buttons) {
      button.removeEventListener('pointermove', move);
      button.removeEventListener('pointerleave', leave);
    }
  };
}

/**
 * One mark slides between the items of a row: under the pointer or the focus,
 * and back to the current item (`aria-current` or `aria-pressed`) after.
 * The row needs `position: relative` and holds an element `.rx-slide`.
 */
export function slideMark(row: HTMLElement, { animate }: SpringEngine) {
  const mark = row.querySelector<HTMLElement>('.rx-slide');
  if (!mark) return () => {};
  const items = 'a, button';
  const current = () =>
    row.querySelector<HTMLElement>(
      ':is(a, button):is([aria-current="page"], [aria-pressed="true"], [aria-current="location"])'
    );
  let isShown = false;
  const go = (item: HTMLElement | null) => {
    if (!item) {
      if (isShown) animate(mark, { opacity: 0 }, { duration: 0.2 });
      isShown = false;
      return;
    }
    const to = {
      x: item.offsetLeft,
      y: item.offsetTop,
      width: item.offsetWidth,
      height: item.offsetHeight,
    };
    // The first time it appears in place instead of flying in from a corner.
    if (!isShown) {
      animate(mark, to, { duration: 0 });
      animate(mark, { opacity: 1 }, { duration: 0.2 });
    } else animate(mark, to, { type: 'spring', stiffness: 420, damping: 34 });
    isShown = true;
  };
  const enter = (event: Event) => {
    if (!(event.target instanceof Element)) return;
    const item = event.target.closest<HTMLElement>(items);
    if (item && row.contains(item)) go(item);
  };
  const rest = () => go(current());
  row.addEventListener('pointerover', enter);
  row.addEventListener('focusin', enter);
  row.addEventListener('pointerleave', rest);
  row.addEventListener('focusout', rest);
  // A choice made by a press moves the mark once the page has changed.
  const observer = new MutationObserver(rest);
  observer.observe(row, {
    subtree: true,
    childList: true,
    attributeFilter: ['aria-current', 'aria-pressed'],
  });
  const resized = new ResizeObserver(rest);
  resized.observe(row);
  row.dataset.sliding = '';
  return () => {
    observer.disconnect();
    resized.disconnect();
    row.removeEventListener('pointerover', enter);
    row.removeEventListener('focusin', enter);
    row.removeEventListener('pointerleave', rest);
    row.removeEventListener('focusout', rest);
  };
}

/**
 * Opens and closes `<details>` inside `root` at the pace of a spring. The
 * element keeps its own meaning: without scripts it opens at once, and a
 * keyboard press goes the same way as a click.
 */
export function unfoldDetails(root: HTMLElement, { animate }: SpringEngine) {
  const running = new Map<HTMLDetailsElement, { stop: () => void }>();
  const press = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) return;
    const summary = event.target.closest('summary');
    const details = summary?.parentElement;
    if (!summary || !(details instanceof HTMLDetailsElement)) return;
    event.preventDefault();
    const from = details.offsetHeight;
    // A second press while it still moves turns it around.
    const isClosing = details.open && !details.hasAttribute('data-closing');
    running.get(details)?.stop();
    details.style.height = '';
    details.toggleAttribute('data-closing', isClosing);
    details.open = true;
    const style = getComputedStyle(details);
    const edges =
      Number.parseFloat(style.borderTopWidth) +
      Number.parseFloat(style.borderBottomWidth) +
      Number.parseFloat(style.paddingTop) +
      Number.parseFloat(style.paddingBottom);
    const to = isClosing ? summary.offsetHeight + edges : details.offsetHeight;
    details.style.overflow = 'clip';
    details.style.boxSizing = 'border-box';
    const move = animate(
      details,
      { height: [`${from}px`, `${to}px`] },
      isCalm()
        ? { duration: 0.24, ease: 'easeOut' }
        : { type: 'spring', stiffness: 260, damping: 30 }
    );
    running.set(details, move);
    move.then(() => {
      if (running.get(details) !== move) return;
      running.delete(details);
      if (isClosing) details.open = false;
      details.removeAttribute('data-closing');
      details.style.cssText = '';
    });
  };
  root.addEventListener('click', press);
  return () => root.removeEventListener('click', press);
}

/** A page opened from another one comes in softly instead of jumping in. */
export function enterPage(page: HTMLElement, { animate }: SpringEngine) {
  animate(
    page,
    isCalm() ? { opacity: [0, 1] } : { opacity: [0, 1], y: [16, 0] },
    { duration: 0.36, ease: [0.22, 1, 0.36, 1] }
  ).then(() => {
    // A leftover transform would pin what is `fixed` inside.
    page.style.transform = '';
  });
}

const gliding = new WeakMap<Element, { stop: () => void }>();

/**
 * Cards that stay after a filter glide to their new places, new ones appear.
 * `change` may show its result a moment later, as a new address does.
 */
export function glide(
  root: HTMLElement,
  selector: string,
  change: () => void,
  { animate }: SpringEngine
) {
  const isNear = (box: DOMRect) =>
    box.bottom > -200 && box.top < window.innerHeight + 200;
  const before = new Map<Element, DOMRect>();
  const cards = () => root.querySelectorAll<HTMLElement>(selector);
  for (const card of cards()) {
    const box = card.getBoundingClientRect();
    if (isNear(box)) before.set(card, box);
  }
  const calm = isCalm();
  // Runs before the changed list is painted.
  const observer = new MutationObserver(() => {
    observer.disconnect();
    clearTimeout(limit);
    // Motion remembers where a stopped card was and would write that place
    // back, so every such card gets a new end below.
    const stopped = new Set<HTMLElement>();
    for (const card of cards()) {
      const glide = gliding.get(card);
      if (!glide) continue;
      glide.stop();
      gliding.delete(card);
      card.style.transform = '';
      stopped.add(card);
    }
    let order = 0;
    const moves = [...cards()]
      .map((card) => ({ card, box: card.getBoundingClientRect() }))
      .filter(({ box }) => isNear(box));
    for (const { card, box } of moves) {
      const old = before.get(card);
      const isMoved = old && (old.top !== box.top || old.left !== box.left);
      if (!calm && isMoved) stopped.delete(card);
      if (!old) {
        animate(
          card,
          calm ? { opacity: [0, 1] } : { opacity: [0, 1], scale: [0.94, 1] },
          { duration: 0.32, delay: Math.min(order++, 12) * 0.02 }
        );
      } else if (calm && isMoved) {
        // In a new place at once, and seen to be new there.
        animate(
          card,
          { opacity: [0.35, 1] },
          { duration: 0.42, delay: Math.min(order++, 12) * 0.025 }
        );
      } else if (isMoved) {
        const move = animate(
          card,
          { x: [old.left - box.left, 0], y: [old.top - box.top, 0] },
          { type: 'spring', stiffness: 260, damping: 30 }
        );
        gliding.set(card, move);
        move.then(() => {
          if (gliding.get(card) === move) gliding.delete(card);
        });
      }
    }
    for (const card of stopped) animate(card, { x: 0, y: 0 }, { duration: 0 });
  });
  observer.observe(root, { childList: true, subtree: true });
  const limit = setTimeout(() => observer.disconnect(), 500);
  change();
}

/** An element of a new page continues from the place `from` of the old one. */
export function flyFrom(
  target: HTMLElement,
  from: DOMRect,
  { animate }: SpringEngine
) {
  if (isCalm()) return;
  const to = target.getBoundingClientRect();
  target.style.transformOrigin = '0 0';
  animate(
    target,
    {
      x: [from.left - to.left, 0],
      y: [from.top - to.top, 0],
      scale: [from.width / to.width, 1],
    },
    { type: 'spring', stiffness: 230, damping: 26 }
  );
}
