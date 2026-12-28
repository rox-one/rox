import { fireAndForget } from '@core/util/fireAndForget';

type Engines = {
  /** Motion: places, sizes, presence. */
  move: typeof import('motion').animate;
  /** Anime.js: short sequences and reflections on a layer of their own. */
  sequence: typeof import('animejs/animation').animate;
};

let engines: Engines | undefined;
let loading: Promise<void> | undefined;

async function load(): Promise<void> {
  const [motion, anime] = await Promise.all([
    import('motion'),
    import('animejs/animation'),
  ]);
  engines = { move: motion.animate, sequence: anime.animate };
}

/**
 * Both animation libraries once they are here. The first call fetches them;
 * until then, and if that fails, what would move is simply shown in its place.
 */
export function motionEngines(): Engines | undefined {
  if (!engines && !loading) {
    loading = load().catch((error: unknown) => {
      loading = undefined;
      throw error;
    });
    fireAndForget(loading, 'motion-engines');
  }
  return engines;
}

/** Long enough for a page to finish what a person waits for. */
const WARM_UP_DELAY_MS = 1500;
let isWarmUpPlanned = false;

/** Fetches the libraries ahead of the first effect, after the page's own work. */
export function warmUpMotion(): void {
  if (isWarmUpPlanned) return;
  isWarmUpPlanned = true;
  setTimeout(motionEngines, WARM_UP_DELAY_MS);
}
