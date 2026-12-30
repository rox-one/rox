import type { Component } from 'solid-js';
import type { ModuleId } from '../../core/modules';
import { isPageScene, type SceneId } from './scene-ids';
import './scenes.css';
// Include the styles for first interaction in the scene stylesheet. Otherwise
// the dynamic module waits for two additional CSS requests before it can run.
import './contract.css';
import './hint.css';

// Group adjacent cards and keep Mail, Tasks and Documents together because
// they share the contract inspector. Each key must exist in its own module.
const conversations = () => import('./catalog/conversations');
const contract = () => import('./catalog/contract');
const collaboration = () => import('./catalog/collaboration');
const records = () => import('./catalog/records');
const planning = () => import('./catalog/planning');

const sections: { [K in ModuleId]: () => Promise<Record<K, Component>> } = {
  agent: conversations,
  chat: conversations,
  mail: contract,
  task: contract,
  doc: contract,
  call: collaboration,
  canvas: collaboration,
  drive: collaboration,
  note: records,
  table: records,
  database: records,
  crm: records,
  calendar: planning,
  form: planning,
  routine: planning,
};

async function loadModule<K extends ModuleId>(id: K): Promise<Component> {
  const section = await sections[id]();
  return section[id];
}

export async function loadScene(id: SceneId): Promise<Component> {
  return isPageScene(id)
    ? (await import('./page-scenes')).PAGE_SCENES[id]
    : loadModule(id);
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

/** Mount the visible deck without racing its offscreen neighbors. Direct
    links and the finder request their target independently. */
export function whenVisible(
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
      { root: host.closest('#app-scroll-root') }
    );
    observer.observe(host);
  }
  // The heading can be the last visible line on screen. A keyboard visitor
  // needs the controls on their next Tab, before the still itself is visible.
  const heading = host.closest('.rx-tile')?.querySelector('.rx-tile-head');
  const prepare = () => {
    void retry();
  };
  heading?.addEventListener('focusin', prepare, { once: true });
  return {
    stop() {
      observer?.disconnect();
      heading?.removeEventListener('focusin', prepare);
    },
  };
}
