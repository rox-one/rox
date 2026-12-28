/** Tells the styles where the pointer is, for the chips around the app icon and
    the light on a card. One listener serves the whole page. */
export function followPointer(page: HTMLElement) {
  if (!window.matchMedia('(hover: hover)').matches) return;
  page.addEventListener(
    'pointermove',
    (event) => {
      if (!(event.target instanceof Element)) return;
      const area = event.target.closest<HTMLElement>('.rx-hero, .rx-tile');
      if (!area) return;
      const box = area.getBoundingClientRect();
      const [x, y] = [event.clientX - box.left, event.clientY - box.top];
      if (area.matches('.rx-tile')) {
        area.style.setProperty('--mx', `${x}px`);
        area.style.setProperty('--my', `${y}px`);
      } else {
        area.style.setProperty('--px', (x / box.width - 0.5).toFixed(3));
        area.style.setProperty('--py', (y / box.height - 0.5).toFixed(3));
      }
    },
    { passive: true }
  );
}
