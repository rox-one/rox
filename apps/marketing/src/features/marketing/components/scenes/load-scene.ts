import type { Component } from 'solid-js';
import { isPageScene, type SceneId } from './scene-ids';
import './scenes.css';

export async function loadScene(id: SceneId): Promise<Component> {
  return isPageScene(id)
    ? (await import('./page-scenes')).PAGE_SCENES[id]
    : (await import('./index')).SCENES[id];
}

/** The scenes are in the prerendered page only; the browser build drops this
    import, so their code is no part of the first load. */
export const prerendered: Record<SceneId, Component> | undefined = import.meta
  .env.SSR
  ? {
      ...(await import('./index')).SCENES,
      ...(await import('./page-scenes')).PAGE_SCENES,
    }
  : undefined;

/** Starts a scene's code a little before the visitor reaches it. */
const AHEAD = '300px';

/** Keep observing after a failed import. A retry and a fresh intersection
    go through the same guard to avoid two concurrent renders. */
export function whenNear(
  host: HTMLElement,
  start: () => Promise<void>,
  fail: () => void
) {
  let observer: IntersectionObserver | undefined;
  let loading = false;
  const retry = async () => {
    if (loading) return;
    loading = true;
    try {
      await start();
      observer?.disconnect();
    } catch {
      loading = false;
      fail();
    }
  };
  if (typeof IntersectionObserver === 'undefined') {
    void retry();
  } else {
    observer = new IntersectionObserver(
      (entries) => {
        if (entries.at(-1)?.isIntersecting) void retry();
      },
      { root: host.closest('#app-scroll-root'), rootMargin: AHEAD }
    );
    observer.observe(host);
  }
  return { retry, stop: () => observer?.disconnect() };
}
