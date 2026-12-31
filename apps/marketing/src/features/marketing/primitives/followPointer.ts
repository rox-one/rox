/** Tells the styles where the pointer is, for the light on a card and for the
    picture that leans to it. One listener serves the whole page and measures
    at most once a frame. */
export function followPointer(page: HTMLElement) {
  if (!window.matchMedia('(hover: hover)').matches) return;
  let last: PointerEvent | undefined;
  const follow = () => {
    const event = last;
    last = undefined;
    if (!(event?.target instanceof Element)) return;
    const card = event.target.closest<HTMLElement>(
      '.rx-tile, .rx-card, .rx-model'
    );
    if (!card) return;
    const box = card.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    card.style.setProperty('--mx', `${x}px`);
    card.style.setProperty('--my', `${y}px`);
    // From -1 to 1, the middle of the card is 0.
    card.style.setProperty('--px', ((x / box.width) * 2 - 1).toFixed(2));
    card.style.setProperty('--py', ((y / box.height) * 2 - 1).toFixed(2));
  };
  page.addEventListener(
    'pointermove',
    (event) => {
      if (!last) requestAnimationFrame(follow);
      last = event;
    },
    { passive: true }
  );
}
