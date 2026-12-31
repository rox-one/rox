import { onCleanup } from 'solid-js';

/** Only the most recent pointer position is relevant to the next paint. */
export function followPointer(page: HTMLElement) {
  if (!window.matchMedia('(hover: hover)').matches) return;
  let frame = 0;
  let pending: PointerEvent | undefined;
  const cancel = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    pending = undefined;
  };
  const paint = () => {
    frame = 0;
    const event = pending;
    pending = undefined;
    if (!(event?.target instanceof Element)) return;
    const card = event.target.closest<HTMLElement>(
      '.rx-tile, .rx-card, .rx-model'
    );
    if (!card || !page.contains(card)) return;
    const box = card.getBoundingClientRect();
    card.style.setProperty('--mx', String(event.clientX - box.left) + 'px');
    card.style.setProperty('--my', String(event.clientY - box.top) + 'px');
  };
  const move = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return;
    pending = event;
    if (!frame) frame = requestAnimationFrame(paint);
  };
  page.addEventListener('pointermove', move, { passive: true });
  page.addEventListener('pointerout', cancel);
  page.addEventListener('pointercancel', cancel);
  onCleanup(() => {
    cancel();
    page.removeEventListener('pointermove', move);
    page.removeEventListener('pointerout', cancel);
    page.removeEventListener('pointercancel', cancel);
  });
}
