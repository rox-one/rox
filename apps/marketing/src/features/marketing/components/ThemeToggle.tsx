import Moon from '@phosphor/moon.svg';
import Sun from '@phosphor/sun.svg';
import { createSignal, onMount } from 'solid-js';
import {
  choosePalette,
  type SitePalette,
  sitePalette,
} from '../../setup/sitePalette';
import { isCalm } from '../primitives/motion';
import './theme-toggle.css';

/**
 * The next palette opens as a circle from the switch. With less motion the two
 * palettes fade into each other; a browser without view transitions switches
 * at once.
 */
function spreadPalette(palette: SitePalette, from: HTMLElement) {
  const change = () => choosePalette(palette);
  if (!document.startViewTransition || document.hidden) return change();
  if (isCalm()) return void document.startViewTransition(change);
  const root = document.documentElement;
  const box = from.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const radius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );
  root.dataset.paletteSpreads = '';
  const transition = document.startViewTransition(change);
  transition.ready.then(
    () => {
      root.animate(
        {
          clipPath: [
            `circle(0 at ${x}px ${y}px)`,
            `circle(${radius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 620,
          easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
          pseudoElement: '::view-transition-new(root)',
        }
      );
    },
    () => {}
  );
  transition.finished.finally(() => delete root.dataset.paletteSpreads);
}

/**
 * Switches the website between its dark and light palettes.
 * Both icons are always rendered and CSS shows the one for the palette on
 * <html>, so the prerendered light markup needs no change for a dark visitor.
 */
export function ThemeToggle() {
  // Hydration keeps the prerendered (light) attributes and skips the first
  // attribute write, so the label only follows the palette once mounted.
  const [mounted, setMounted] = createSignal(false);
  onMount(() => setMounted(true));

  const nextPalette = () => (sitePalette() === 'cream' ? 'dark' : 'cream');

  return (
    <button
      type="button"
      class="site-theme-toggle"
      aria-label={
        mounted() && nextPalette() === 'cream' ? 'Светлая тема' : 'Тёмная тема'
      }
      onClick={(event) => spreadPalette(nextPalette(), event.currentTarget)}
    >
      <Sun class="site-theme-toggle-light" aria-hidden="true" />
      <Moon class="site-theme-toggle-dark" aria-hidden="true" />
    </button>
  );
}
