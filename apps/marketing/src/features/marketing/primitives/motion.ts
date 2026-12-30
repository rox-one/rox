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
  const part = options.part ?? 0.3;
  const seen = new IntersectionObserver(
    (entries) => {
      const entry = entries.at(-1);
      if (!entry?.isIntersecting || entry.intersectionRatio < part) {
        options.leave?.();
        return;
      }
      if (options.once) seen.disconnect();
      enter();
    },
    { threshold: part }
  );
  seen.observe(element);
  return () => seen.disconnect();
}

/** Words that wait below the screen come up one after another once reached. */
export function revealWords(words: readonly HTMLElement[]): Stop {
  const first = words[0];
  if (!first || isCalm() || typeof IntersectionObserver === 'undefined')
    return () => {};
  return withAnime(({ animate, stagger, utils }) => {
    // What is already on the screen stays as it is.
    if (first.getBoundingClientRect().top < window.innerHeight) return;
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

/** Stretches a line as the page is read. */
export function showProgress(line: HTMLElement): Stop {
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
