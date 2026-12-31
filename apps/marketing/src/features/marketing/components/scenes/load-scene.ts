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
const AHEAD = '600px';

/** Calls `start` shortly before `host` scrolls into view, and again the next
    time it comes near if that failed. Returns what ends the watch. */
export function whenNear(host: HTMLElement, start: () => Promise<void>) {
  let ended = false;
  const near = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return;
      near.unobserve(host);
      start().catch(() => {
        // The still picture stays.
        if (!ended) near.observe(host);
      });
    },
    { root: host.closest('#app-scroll-root'), rootMargin: AHEAD }
  );
  near.observe(host);
  return () => {
    ended = true;
    near.disconnect();
  };
}
