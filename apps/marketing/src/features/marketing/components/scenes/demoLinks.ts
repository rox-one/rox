import { useBeforeLeave, useLocation, useNavigate } from '@solidjs/router';
import { createEffect, on, onCleanup } from 'solid-js';
import { MODULES, type ModuleId } from '../../core/modules';
import { isPageScene, SCENE_TITLES, type SceneId } from './scene-ids';

// Public identifiers survive translation. The main scene uses the module id.
const variants: Record<ModuleId, readonly string[]> = {
  agent: [
    'choose',
    'crew',
    'desk',
    'terminal',
    'sources',
    'team',
    'passport',
    'duel',
    'layers',
  ],
  calendar: ['common-hour', 'booking'],
  call: ['guest', 'screen'],
  canvas: ['live', 'sketch'],
  chat: ['recap', 'access', 'poll'],
  crm: ['new', 'silent'],
  database: ['fill', 'relations'],
  doc: ['comments', 'versions'],
  drive: ['roles', 'attachments'],
  form: ['conditions', 'meeting'],
  mail: ['draft', 'focus', 'later'],
  note: ['markdown', 'mentions'],
  routine: ['words', 'runs'],
  table: ['chart', 'ask'],
  task: ['mail', 'agent', 'hours'],
};

export function demoKey(id: SceneId, index: number) {
  if (isPageScene(id) || !index) return id;
  return `${id}-${variants[id][index - 1]}`;
}

export const EXAMPLES = MODULES.flatMap(({ id, title }) =>
  SCENE_TITLES[id].map((label, index) => ({
    key: demoKey(id, index),
    title: `${title} · ${label}`,
  }))
);

export type DemoPosition = { demo: string; step: number };

type DemoState = {
  demoTop: number;
  demoPrevious: DemoPosition;
  demoJump: boolean;
};

export function demoUrl(
  path: string,
  { demo, step }: DemoPosition,
  search = ''
) {
  const query = new URLSearchParams(search);
  query.set('demo', demo);
  query.set('step', String(step));
  return `${path}?${query}`;
}

export function readPosition(search: string): DemoPosition | undefined {
  const query = new URLSearchParams(search);
  const demo = query.get('demo');
  const raw = query.get('step') ?? '1';
  if (!demo || !/^[1-9]\d{0,3}$/.test(raw)) return;
  return { demo, step: Number(raw) };
}

// Save the old scroll position in the history entry being left. The site's
// scroll surface lives inside the router, so the browser cannot restore it.
export function useOpenDemo() {
  const location = useLocation();
  const navigate = useNavigate();
  return (next: DemoPosition, previous?: DemoPosition) => {
    const top = document.getElementById('app-scroll-root')?.scrollTop;
    const url = demoUrl(location.pathname, next, location.search);
    const samePage = url === location.pathname + location.search;
    if (!samePage) {
      window.history.replaceState(
        { ...window.history.state, demoTop: top, demoPrevious: previous },
        ''
      );
    }
    navigate(url, {
      scroll: false,
      replace: samePage,
      state: { demoJump: !previous },
    });
  };
}

/** Subscribe once per page, including the single-example product pages. */
export function restoreDemoScroll() {
  const location = useLocation<DemoState>();
  useBeforeLeave(({ to }) => {
    // The router's popstate handler already moved to a different entry.
    if (typeof to !== 'string' || to.startsWith(location.pathname + '?'))
      return;
    const demoTop = document.getElementById('app-scroll-root')?.scrollTop;
    window.history.replaceState({ ...window.history.state, demoTop }, '');
  });
  createEffect(
    on(
      () => location.state,
      (state) => {
        const top = state?.demoTop;
        if (typeof top !== 'number') return;
        const root = document.getElementById('app-scroll-root');
        if (!root) return;
        root.scrollTop = top;
        // The route transition also schedules a reset on the next paint.
        const frame = requestAnimationFrame(() => {
          root.scrollTop = top;
        });
        onCleanup(() => cancelAnimationFrame(frame));
      }
    )
  );
}

export function useDemoLocation(
  id: SceneId,
  single: boolean,
  visit: (example: number, step: number, reveal: boolean) => void
) {
  const location = useLocation<DemoState>();
  let initial = true;
  createEffect(
    on([() => location.search, () => location.state], ([search, state]) => {
      const first = initial;
      initial = false;
      const position = readPosition(search) ?? state?.demoPrevious;
      if (!position) return;
      const index =
        single || isPageScene(id)
          ? position.demo === id
            ? 0
            : -1
          : SCENE_TITLES[id].findIndex(
              (_, i) => demoKey(id, i) === position.demo
            );
      if (index < 0) return;
      // An in-place control already applied its own state. Only a bookmark,
      // history traversal or a jump from the finder should change the view.
      visit(
        index,
        position.step - 1,
        (first || state?.demoJump !== false) && state?.demoTop === undefined
      );
    })
  );
}
