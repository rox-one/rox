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
const loadAnime = () => {
  anime ??= painted()
    .then(() => import('./motionAnime'))
    .catch((error) => {
      anime = undefined;
      throw error;
    });
  return anime;
};
const loadSprings = () => {
  springs ??= painted()
    .then(() => import('./motionSprings'))
    .catch((error) => {
      springs = undefined;
      throw error;
    });
  return springs;
};

function withLibrary<Library>(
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
  // What is already on the screen stays as it is.
  if (!first || first.getBoundingClientRect().top < window.innerHeight)
    return () => {};
  return withAnime(({ animate, stagger, utils }) => {
    utils.set([...words], { opacity: 0.12 });
    let playing: ReturnType<typeof animate> | undefined;
    const stop = whenSeen(
      first,
      () => {
        playing = animate([...words], {
          opacity: 1,
          duration: 700,
          delay: stagger(60),
          ease: 'outQuad',
        });
      },
      { once: true, part: 0 }
    );
    return () => {
      stop();
      playing?.pause();
      for (const word of words) word.style.removeProperty('opacity');
    };
  });
}

/** Draws the lines of an icon again. Strokes only; a filled shape stays. */
export function drawIcon(icon: SVGElement): Stop {
  return withAnime(({ animate, stagger, svg }) => {
    const lines = icon.querySelectorAll<SVGGeometryElement>(
      'path, circle, rect, line, polyline'
    );
    if (!lines.length) return;
    const drawing = animate(svg.createDrawable(lines), {
      draw: ['0 0', '0 1'],
      duration: 760,
      delay: stagger(70),
      ease: 'inOutQuad',
    });
    return () => {
      drawing.revert();
    };
  });
}

/** A mouse near the element pulls it a little, and a spring takes it back. */
export function magnet(element: HTMLElement, pull = 0.14): Stop {
  if (isCalm() || !window.matchMedia('(hover: hover)').matches) return () => {};
  return withSprings(({ springValue, styleEffect }) => {
    const spring = { stiffness: 260, damping: 18, mass: 0.6 };
    const x = springValue<number>(0, spring);
    const y = springValue<number>(0, spring);
    const stopStyle = styleEffect(element, { x, y });
    const move = (event: PointerEvent) => {
      const box = element.getBoundingClientRect();
      // The box moves with the element: measure from where it rests.
      x.set((event.clientX - box.left - box.width / 2 + x.get()) * pull);
      y.set((event.clientY - box.top - box.height / 2 + y.get()) * pull);
    };
    const leave = () => {
      x.set(0);
      y.set(0);
    };
    element.addEventListener('pointermove', move, { passive: true });
    element.addEventListener('pointerleave', leave);
    return () => {
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerleave', leave);
      stopStyle();
      x.destroy();
      y.destroy();
      element.style.removeProperty('transform');
    };
  });
}

/** The element leans towards the pointer while it moves over `area`. */
export function lean(
  element: HTMLElement,
  area: HTMLElement,
  degrees = 14
): Stop {
  if (isCalm() || !window.matchMedia('(hover: hover)').matches) return () => {};
  return withSprings(({ springValue, styleEffect }) => {
    const spring = { stiffness: 120, damping: 14 };
    const rotateX = springValue<number>(0, spring);
    const rotateY = springValue<number>(0, spring);
    const stopStyle = styleEffect(element, { rotateX, rotateY });
    const move = (event: PointerEvent) => {
      const box = area.getBoundingClientRect();
      rotateY.set(((event.clientX - box.left) / box.width - 0.5) * 2 * degrees);
      rotateX.set((0.5 - (event.clientY - box.top) / box.height) * 2 * degrees);
    };
    const leave = () => {
      rotateX.set(0);
      rotateY.set(0);
    };
    area.addEventListener('pointermove', move, { passive: true });
    area.addEventListener('pointerleave', leave);
    return () => {
      area.removeEventListener('pointermove', move);
      area.removeEventListener('pointerleave', leave);
      stopStyle();
      rotateX.destroy();
      rotateY.destroy();
      element.style.removeProperty('transform');
    };
  });
}

/** Stretches a line as the page is read. */
export function showProgress(line: HTMLElement): Stop {
  return withSprings(({ scroll, springValue, styleEffect }) => {
    const scaleX = springValue<number>(0, { stiffness: 220, damping: 32 });
    const stopStyle = styleEffect(line, { scaleX });
    const container = document.getElementById('app-scroll-root');
    const stopScroll = scroll(
      (progress: number) => scaleX.set(progress),
      container ? { container } : {}
    );
    return () => {
      stopScroll();
      stopStyle();
      scaleX.destroy();
      line.style.removeProperty('transform');
    };
  });
}
