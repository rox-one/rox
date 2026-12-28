/** Tells the styles where the pointer is, for the light on a card. One listener
    serves the whole page. */
export function followPointer(page: HTMLElement) {
  if (!window.matchMedia('(hover: hover)').matches) return;
  page.addEventListener(
    'pointermove',
    (event) => {
      if (!(event.target instanceof Element)) return;
      const card = event.target.closest<HTMLElement>(
        '.rx-tile, .rx-card, .rx-model'
      );
      if (!card) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${event.clientX - box.left}px`);
      card.style.setProperty('--my', `${event.clientY - box.top}px`);
    },
    { passive: true }
  );
}
