import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@solidjs/testing-library';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRODUCT_PAGES } from '../../features/marketing/core/product-pages';
import { App } from './App';
import { createRoot } from 'solid-js';
import {
  createKanban,
  moveCard,
} from '../../features/marketing/components/scenes/createKanban';

vi.mock('../../lib/theme/utils/themeUtils', () => ({
  applyTheme: () => {},
}));

beforeEach(() => {
  window.history.replaceState({}, '', '/email');
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('scrollTo', () => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// Both addresses share one component, which reads its page when it is mounted.
it('replaces the text and the title when moving between product pages', async () => {
  render(() => <App />);
  await screen.findByRole('heading', {
    level: 1,
    name: PRODUCT_PAGES['/email'].heading,
  });
  expect(document.title).toContain(PRODUCT_PAGES['/email'].seo.title);
  fireEvent.click(
    within(screen.getByRole('banner')).getAllByRole('link', {
      name: /^Задачи/,
      hidden: true,
    })[0]
  );
  await waitFor(() => expect(window.location.pathname).toBe('/tasks'));
  await screen.findByRole('heading', {
    level: 1,
    name: PRODUCT_PAGES['/tasks'].heading,
  });
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(document.title).toContain(PRODUCT_PAGES['/tasks'].seo.title);
});

const LANES = [['a', 'b'], ['c'], []];

describe('moveCard', () => {
  it('moves a card to another lane at a row', () => {
    expect(moveCard(LANES, 'a', 1, 0)).toEqual([['b'], ['a', 'c'], []]);
  });
  it('reorders inside a lane and keeps the row in range', () => {
    expect(moveCard(LANES, 'a', 0, 9)).toEqual([['b', 'a'], ['c'], []]);
    expect(moveCard(LANES, 'b', 0, -1)).toEqual([['b', 'a'], ['c'], []]);
  });
});

function board() {
  const onTake = vi.fn();
  const kanban = createRoot(() =>
    createKanban({
      titles: ['Один', 'Два', 'Три'],
      first: LANES,
      height: 200,
      card: 40,
      step: 50,
      onTake,
    })
  );
  const parent = document.createElement('div');
  parent.getBoundingClientRect = () => new DOMRect(0, 0, 300, 200);
  const card = document.createElement('button');
  Object.defineProperty(card, 'offsetParent', { value: parent });
  card.setPointerCapture = vi.fn();
  const on = kanban.handlers('a');
  const pointer = (x: number, y: number) =>
    ({
      pointerId: 1,
      button: 0,
      clientX: x,
      clientY: y,
      currentTarget: card,
    }) as unknown as PointerEvent;
  const click = (detail: number) => ({ detail }) as MouseEvent;
  return { kanban, on, onTake, pointer, click };
}

describe('createKanban', () => {
  it('drags a card to the lane under the pointer and ignores the click after', () => {
    const { kanban, on, onTake, pointer, click } = board();
    on.onPointerDown(pointer(50, 20));
    on.onPointerMove(pointer(52, 20));
    expect(kanban.held()).toBeUndefined();
    on.onPointerMove(pointer(150, 70));
    expect(kanban.held()?.id).toBe('a');
    expect(kanban.place('a').translate).toBe('100px 50px');
    expect(onTake).toHaveBeenCalledOnce();
    on.onPointerUp(pointer(150, 70));
    on.onClick(click(1));
    expect(kanban.lanes()).toEqual([['b'], ['c', 'a'], []]);
    expect(kanban.said()).toBe('a: Два, место 2');
  });

  it('puts the card back when the page takes the pointer or loses the release', () => {
    const { kanban, on, pointer } = board();
    on.onPointerDown(pointer(50, 20));
    on.onPointerMove(pointer(250, 20));
    expect(kanban.lane('a')).toBe(2);
    on.onPointerCancel(pointer(250, 20));
    expect(kanban.lanes()).toEqual(LANES);
    on.onPointerDown(pointer(50, 20));
    on.onPointerMove(pointer(250, 20));
    on.onLostPointerCapture(pointer(250, 20));
    on.onPointerMove(pointer(150, 20));
    expect(kanban.lanes()).toEqual(LANES);
    expect(kanban.held()).toBeUndefined();
  });

  it('moves with a press and with the arrows, a key press after a drag too', () => {
    const { kanban, on, pointer, click } = board();
    on.onPointerDown(pointer(50, 20));
    on.onPointerMove(pointer(150, 20));
    on.onPointerUp(pointer(150, 20));
    on.onClick(click(0));
    expect(kanban.lane('a')).toBe(2);
    const key = (name: string) =>
      on.onKeyDown({
        key: name,
        preventDefault: vi.fn(),
      } as unknown as KeyboardEvent);
    key('ArrowRight');
    expect(kanban.lane('a')).toBe(2);
    key('ArrowLeft');
    expect(kanban.lane('a')).toBe(1);
  });
});
