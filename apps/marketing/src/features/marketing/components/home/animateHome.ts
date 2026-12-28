import {
  drawIcon,
  lean,
  magnet,
  revealWords,
  type Stop,
  stopAll,
  whenSeen,
  withAnime,
} from '../../primitives/motion';

const all = <Kind extends Element>(root: Element, selector: string) =>
  Array.from(root.querySelectorAll<Kind>(selector));

/** Splits a word into letters the first time the pointer comes to it. */
function lettersOf(word: HTMLElement): readonly HTMLElement[] {
  if (!word.firstElementChild) {
    const letters = Array.from(word.textContent ?? '', (letter) => {
      const span = document.createElement('span');
      span.className = 'rx-letter';
      span.textContent = letter;
      return span;
    });
    word.replaceChildren(...letters);
  }
  return Array.from(word.children) as HTMLElement[];
}

/** A wave runs through the letters from the one under the pointer. */
function rippleHeading(heading: HTMLElement): Stop {
  if (!window.matchMedia('(hover: hover)').matches) return () => {};
  return withAnime(({ animate, stagger }) => {
    const waves = new Map<HTMLElement, ReturnType<typeof animate>>();
    const enter = (event: PointerEvent) => {
      const word =
        event.target instanceof Element &&
        event.target.closest<HTMLElement>('.rx-word');
      if (!word || (waves.has(word) && !waves.get(word)?.completed)) return;
      const letters = lettersOf(word);
      const box = word.getBoundingClientRect();
      const from = Math.round(
        ((event.clientX - box.left) / box.width) * (letters.length - 1)
      );
      waves.set(
        word,
        animate([...letters], {
          y: [0, '-0.09em', 0],
          color: ['#4f91bc', '#4f91bc', getComputedStyle(heading).color],
          duration: 720,
          delay: stagger(34, {
            from: Math.max(0, Math.min(letters.length - 1, from)),
          }),
          ease: 'inOutSine',
          // The letters take the color of the theme again.
          onComplete: () => {
            for (const letter of letters) letter.removeAttribute('style');
          },
        })
      );
    };
    heading.addEventListener('pointerover', enter);
    return () => {
      heading.removeEventListener('pointerover', enter);
      for (const wave of waves.values()) wave.revert();
    };
  });
}

/** The four objects light up as a dot carries the work from one to the next. */
function followLinks(board: HTMLElement): Stop {
  return withAnime(({ createTimeline, svg }) => {
    const lines = all<SVGPathElement>(board, '.rx-linked-way');
    const dot = board.querySelector<HTMLElement>('.rx-linked-dot');
    const items = all<HTMLElement>(board, '.rx-linked-item');
    if (!dot || lines.length !== items.length - 1) return;
    const light = (index: number) => () => {
      for (const [place, item] of items.entries())
        item.dataset.lit = String(place === index);
    };
    const timeline = createTimeline({
      loop: true,
      loopDelay: 1600,
      autoplay: false,
    }).call(light(0), 0);
    const drawn = svg.createDrawable(lines);
    for (const [index, line] of lines.entries()) {
      const at = 700 + index * 1700;
      timeline
        .add(dot, { opacity: [0, 1], duration: 160 }, at)
        .add(
          dot,
          {
            ...svg.createMotionPath(line),
            duration: 1000,
            ease: 'inOutCubic',
          },
          at
        )
        .add(
          drawn[index]!,
          { draw: ['0 0', '0 1'], duration: 1000, ease: 'inOutCubic' },
          at
        )
        .add(dot, { opacity: 0, duration: 200 }, at + 940)
        .call(light(index + 1), at + 960);
    }
    timeline.add(lines, { opacity: [1, 0], duration: 500 }, 700 + 3 * 1700);
    const stopSeen = whenSeen(board, () => timeline.play(), {
      leave: () => timeline.pause(),
    });
    return () => {
      stopSeen();
      timeline.revert();
      for (const item of items) delete item.dataset.lit;
    };
  });
}

/** The code sample appears piece by piece, the way it would be written. */
function writeCode(panel: HTMLElement): Stop {
  return withAnime(({ animate, stagger, utils }) => {
    // What is already on the screen stays as it is.
    if (panel.getBoundingClientRect().top < window.innerHeight) return;
    const pieces = all<HTMLElement>(panel, 'pre code > span');
    utils.set(pieces, { opacity: 0 });
    let writing: ReturnType<typeof animate> | undefined;
    const show = () => {
      for (const piece of pieces) piece.style.removeProperty('opacity');
    };
    const stopSeen = whenSeen(
      panel,
      () => {
        writing = animate(pieces, {
          opacity: [0, 1],
          duration: 260,
          delay: stagger(110),
          ease: 'outQuad',
          onComplete: show,
        });
      },
      { once: true }
    );
    return () => {
      stopSeen();
      writing?.pause();
      show();
    };
  });
}

/** The icon of a card draws itself when the card comes in and under a mouse. */
function drawCardIcon(card: HTMLElement): Stop {
  const icon = card.querySelector<SVGElement>('h3 svg');
  if (!icon) return () => {};
  let stop: Stop = () => {};
  const draw = () => {
    stop();
    stop = drawIcon(icon);
  };
  const enter = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') draw();
  };
  card.addEventListener('pointerenter', enter);
  const stopSeen = whenSeen(card, draw, { once: true });
  return () => {
    card.removeEventListener('pointerenter', enter);
    stopSeen();
    stop();
  };
}

/** Everything on the home page that moves by code. */
export function animateHome(page: HTMLElement): Stop {
  const hero = page.querySelector<HTMLElement>('.rx-hero');
  const heading = page.querySelector<HTMLElement>('h1');
  const icon = page.querySelector<HTMLElement>('.rx-hero-icon');
  const board = page.querySelector<HTMLElement>('.rx-linked-board');
  const code = page.querySelector<HTMLElement>('.rx-code');
  return stopAll(
    ...(hero && icon ? [lean(icon, hero)] : []),
    ...(heading ? [rippleHeading(heading)] : []),
    ...(board ? [followLinks(board)] : []),
    ...(code ? [writeCode(code)] : []),
    ...all<HTMLElement>(page, '.rx-button-big').map((button) => magnet(button)),
    ...all<HTMLElement>(page, '.rx-tile').map(drawCardIcon),
    ...all<HTMLElement>(page, 'h2').map((title) =>
      revealWords(all<HTMLElement>(title, '.rx-word'))
    )
  );
}
