const stills = new Map<string, ChildNode[]>();

/** Takes the still scenes out of a prerendered page that is about to be drawn
    again, so that its cards never stand empty and never change their height. */
export function keepStills(root: ParentNode) {
  for (const host of root.querySelectorAll<HTMLElement>('.rs-host')) {
    const id = host.dataset.scene;
    if (id) stills.set(id, [...host.childNodes]);
  }
}

/** Puts the kept scene into its new place, once. */
export function showStill(host: HTMLElement) {
  const id = host.dataset.scene ?? '';
  const kept = stills.get(id);
  stills.delete(id);
  if (kept && !host.firstChild) host.append(...kept);
}

/** A scene may grow while it plays but never pulls the page up again. The kept
    height belongs to one width only. */
export function keepHeight(host: HTMLElement) {
  let width: number | undefined;
  let kept = 0;
  const resized = new ResizeObserver(([entry]) => {
    // Use the browser's batched measurements. Reading offsetWidth after each
    // min-height write otherwise forces layout across the entire catalogue.
    const box = entry.borderBoxSize?.[0];
    const nextWidth = box?.inlineSize ?? entry.contentRect.width;
    const height = box?.blockSize ?? entry.contentRect.height;
    if (nextWidth !== width) {
      width = nextWidth;
      if (kept && height <= kept) {
        // Drop the previous width's floor before measuring a shorter scene.
        kept = 0;
        host.style.minHeight = '';
        return;
      }
    }
    if (height <= kept) return;
    kept = height;
    host.style.minHeight = `${kept}px`;
  });
  resized.observe(host);
  return () => resized.disconnect();
}
