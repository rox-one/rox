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
  // Read by the observer, after the browser has laid the page out: reading it
  // here made fifteen cards lay the home page out in turn.
  let width: number | undefined;
  let kept = 0;
  const resized = new ResizeObserver(() => {
    width ??= host.offsetWidth;
    if (host.offsetWidth !== width) {
      width = host.offsetWidth;
      kept = 0;
      host.style.minHeight = '';
      return;
    }
    if (host.offsetHeight <= kept) return;
    kept = host.offsetHeight;
    host.style.minHeight = `${kept}px`;
  });
  resized.observe(host);
  return () => resized.disconnect();
}
