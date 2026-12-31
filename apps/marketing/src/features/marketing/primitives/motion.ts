/**
 * The website's movement in code. Both libraries come after the page is
 * painted, so a page reads and works before them and without them.
 *
 * Small movement stays in its place (lines, fades, a press) and plays for
 * everybody. Large movement (following the pointer, tilting, flying in) stops
 * for a visitor who asked for less motion: check `isCalm` before starting it.
 *
 * Every helper returns a function that stops it and leaves the element as the
 * styles draw it. Call it on cleanup.
 */
export type Stop = () => void;
type Anime = typeof import('./motionAnime');
type Springs = typeof import('./motionSprings');

export const isCalm = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Two frames later the first paint is on the screen. */
const painted = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });

let anime: Promise<Anime> | undefined;
let springs: Promise<Springs> | undefined;
/** A failed download is not kept, so the next call tries again. */
export const loadAnime = () => {
  anime ??= painted()
    .then(() => import('./motionAnime'))
    .catch((error) => {
      anime = undefined;
      throw error;
    });
  return anime;
};
export const loadSprings = () => {
  springs ??= painted()
    .then(() => import('./motionSprings'))
    .catch((error) => {
      springs = undefined;
      throw error;
    });
  return springs;
};

export function withLibrary<Library>(
  load: () => Promise<Library>,
  start: (library: Library) => Stop | undefined
): Stop {
  let stopped = false;
  let stop: Stop | undefined;
  load().then(
    (library) => {
      if (!stopped) stop = start(library);
    },
    // Without the library the page keeps its still picture.
    () => {}
  );
  return () => {
    stopped = true;
    stop?.();
  };
}

/** Runs `start` with anime.js: timelines, drawn lines, movement along a path. */
export const withAnime = (start: (library: Anime) => Stop | undefined) =>
  withLibrary(loadAnime, start);
/** Runs `start` with Motion: springs that follow the pointer. */
export const withSprings = (start: (library: Springs) => Stop | undefined) =>
  withLibrary(loadSprings, start);

export const stopAll =
  (...stops: readonly Stop[]): Stop =>
  () => {
    for (const stop of stops) stop();
  };

/**
 * Runs `enter` when a part of the element comes into view and `leave` when it
 * goes away. With `once` it runs the first time only.
 */
export function whenSeen(
  element: Element,
  enter: () => void,
  options: { leave?: () => void; once?: boolean; part?: number } = {}
): Stop {
  if (typeof IntersectionObserver === 'undefined') return () => {};
  const seen = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) {
        options.leave?.();
        return;
      }
      if (options.once) seen.disconnect();
      enter();
    },
    { threshold: options.part ?? 0.3 }
  );
  seen.observe(element);
  return () => seen.disconnect();
}

/** Words that wait below the screen come up one after another once reached. */
export function revealWords(words: readonly HTMLElement[]): Stop {
  const first = words[0];
  if (!first) return () => {};
  return withAnime(({ animate, stagger, utils }) => {
    let playing: ReturnType<typeof animate> | undefined;
    const stop = fromBelow(
      first,
      () => utils.set([...words], { opacity: 0.12 }),
      () => {
        playing = animate([...words], {
          opacity: 1,
          duration: 700,
          delay: stagger(60),
          ease: 'outQuad',
        });
      }
    );
    return () => {
      stop();
      playing?.pause();
      for (const word of words) word.style.removeProperty('opacity');
    };
  });
}

/**
 * Prepares an element that waits below the screen and shows it once reached.
 * What is already on the screen stays as it is. The browser tells the place:
 * asking for it while a page starts would lay the page out once per element.
 */
export function fromBelow(
  element: Element,
  prepare: () => void,
  show: () => void
): Stop {
  if (typeof IntersectionObserver === 'undefined') return () => {};
  let isReady = false;
  const seen = new IntersectionObserver(([entry]) => {
    if (!entry) return;
    if (entry.isIntersecting) {
      seen.disconnect();
      if (isReady) show();
    } else if (!isReady) {
      // Above the screen: the visitor has passed it already.
      if (entry.boundingClientRect.top < 0) return seen.disconnect();
      isReady = true;
      prepare();
    }
  });
  seen.observe(element);
  return () => seen.disconnect();
}

/** Draws the lines of an icon again. Strokes only; a filled shape stays. */
export function drawIcon(icon: SVGElement): Stop {
  return withAnime(({ animate, stagger, svg }) => {
    const lines = icon.querySelectorAll<SVGGeometryElement>(
      'path, circle, rect, line, polyline'
    );
    if (!lines.length) return;
    // The library leaves its dashes on the lines, also after a revert.
    const clean = () => {
      for (const line of lines) {
        for (const name of [
          'stroke-dasharray',
          'stroke-dashoffset',
          'pathLength',
        ])
          line.removeAttribute(name);
        line.style.removeProperty('stroke-linecap');
      }
    };
    const drawing = animate(svg.createDrawable(lines), {
      draw: ['0 0', '0 1'],
      duration: 760,
      delay: stagger(70),
      ease: 'inOutQuad',
      onComplete: clean,
    });
    return () => {
      drawing.pause();
      clean();
    };
  });
}

/** A pair of springs that write a style on every frame until they rest. */
function followWith(
  { springValue }: Springs,
  options: { stiffness: number; damping: number; mass?: number },
  write: (x: number, y: number) => void
) {
  const x = springValue<number>(0, options);
  const y = springValue<number>(0, options);
  const draw = () => write(x.get(), y.get());
  const stops = [x.on('change', draw), y.on('change', draw)];
  return {
    x,
    y,
    rest: () => {
      x.set(0);
      y.set(0);
    },
    stop: () => {
      for (const stop of stops) stop();
      x.destroy();
      y.destroy();
    },
  };
}

/** Listens to the mouse over an area; a finger has nothing to follow. */
function onHover(
  area: HTMLElement,
  move: (event: PointerEvent) => void,
  leave: () => void
): Stop {
  area.addEventListener('pointermove', move, { passive: true });
  area.addEventListener('pointerleave', leave);
  return () => {
    area.removeEventListener('pointermove', move);
    area.removeEventListener('pointerleave', leave);
  };
}

const followsMouse = () =>
  !isCalm() && window.matchMedia('(hover: hover)').matches;

/**
 * A mouse over the element pulls it a little, and a spring takes it back.
 * It moves by `translate`, so the styles keep `transform` for hover and press.
 */
export function magnet(element: HTMLElement, pull = 0.14): Stop {
  if (!followsMouse()) return () => {};
  return withSprings((library) => {
    const spring = followWith(
      library,
      { stiffness: 260, damping: 18, mass: 0.6 },
      (x, y) => {
        element.style.translate = `${x}px ${y}px`;
      }
    );
    const stopHover = onHover(
      element,
      (event) => {
        // The box moves with the element: measure from where it rests.
        const box = element.getBoundingClientRect();
        const { x, y } = spring;
        x.set((event.clientX - box.left - box.width / 2 + x.get()) * pull);
        y.set((event.clientY - box.top - box.height / 2 + y.get()) * pull);
      },
      spring.rest
    );
    return () => {
      stopHover();
      spring.stop();
      element.style.removeProperty('translate');
    };
  });
}

/** The element leans towards the pointer while it moves over `area`. */
export function lean(
  element: HTMLElement,
  area: HTMLElement,
  degrees = 14
): Stop {
  if (!followsMouse()) return () => {};
  return withSprings((library) => {
    const spring = followWith(
      library,
      { stiffness: 120, damping: 14 },
      (x, y) => {
        element.style.transform = `perspective(500px) rotateX(${-y}deg) rotateY(${x}deg)`;
      }
    );
    const stopHover = onHover(
      area,
      (event) => {
        const box = area.getBoundingClientRect();
        const across = (event.clientX - box.left) / box.width - 0.5;
        const down = (event.clientY - box.top) / box.height - 0.5;
        spring.x.set(across * 2 * degrees);
        spring.y.set(down * 2 * degrees);
      },
      spring.rest
    );
    return () => {
      stopHover();
      spring.stop();
      element.style.removeProperty('transform');
    };
  });
}

/** Stretches a line as the page is read. */
export function showProgress(line: HTMLElement): Stop {
  // The styles do it by themselves, without the library: see site-tokens.css.
  if (globalThis.CSS?.supports?.('animation-timeline: --rx-read'))
    return () => {};
  return withSprings(({ scroll, springValue }) => {
    const read = springValue<number>(0, { stiffness: 220, damping: 32 });
    const stopStyle = read.on('change', (value) => {
      line.style.transform = `scaleX(${value})`;
    });
    const container = document.getElementById('app-scroll-root');
    const page = container ?? document.documentElement;
    const stopScroll = scroll(
      (progress: number) =>
        // A page that fits the screen counts as read to the end; show nothing.
        read.set(page.scrollHeight > page.clientHeight ? progress : 0),
      container ? { container } : {}
    );
    return () => {
      stopScroll();
      stopStyle();
      read.destroy();
      line.style.removeProperty('transform');
    };
  });
}
