import ArrowUp from '@icon/system/regular/arrow-up.svg';
import { createSignal, onCleanup, onMount } from 'solid-js';
import { isCalm } from '../primitives/motion';
import './back-to-top.css';

/** From here on the way back is long enough for a button. */
const FAR_PX = 480;

/** A glass button in the corner that leads back to the top of any page. Its
    ring shows how far the page is read. */
export function BackToTop(props: { root: () => HTMLElement }) {
  let ring!: SVGCircleElement;
  const [far, setFar] = createSignal(false);
  onMount(() => {
    const root = props.root();
    // Where the styles follow the scrolling, the ring needs no script.
    const isDrawn = globalThis.CSS?.supports?.('animation-timeline: --rx-read');
    const read = () => {
      setFar(root.scrollTop > FAR_PX);
      if (isDrawn) return;
      const way = root.scrollHeight - root.clientHeight;
      ring.style.strokeDashoffset = String(
        1 - (way > 0 ? Math.min(1, root.scrollTop / way) : 0)
      );
    };
    read();
    root.addEventListener('scroll', read, { passive: true });
    onCleanup(() => root.removeEventListener('scroll', read));
  });
  return (
    <button
      type="button"
      class="rx rx-to-top"
      lang="ru"
      aria-label="Наверх"
      title="Наверх"
      data-far={far()}
      inert={!far()}
      onClick={() => {
        const root = props.root();
        root.scrollTo({ top: 0, behavior: isCalm() ? 'auto' : 'smooth' });
        // The button leaves; the keyboard goes on from the start of the page.
        root.querySelector<HTMLElement>('.rx-logo')?.focus({
          preventScroll: true,
        });
      }}
    >
      <svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <circle
          ref={ring}
          cx="24"
          cy="24"
          r="22.5"
          pathLength="1"
          transform="rotate(-90 24 24)"
        />
      </svg>
      <ArrowUp width="18" height="18" aria-hidden="true" />
    </button>
  );
}
