import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@solidjs/testing-library';
import { createRoot, createSignal } from 'solid-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFigures } from '../../features/marketing/components/home/StatsStrip';
import {
  createKanban,
  moveCard,
} from '../../features/marketing/components/scenes/createKanban';
import { hint } from '../../features/marketing/components/scenes/hint';
import {
  PART_GROUPS,
  PRODUCT_PAGES,
} from '../../features/marketing/core/product-pages';
import { App } from './App';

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
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('scrollTo', () => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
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

it('offers every product page once among the parts of Rox', () => {
  expect(PART_GROUPS.flatMap((group) => group.paths).sort()).toEqual(
    Object.keys(PRODUCT_PAGES).sort()
  );
});

describe('readFigures', () => {
  const answer = {
    dataSource: 'demo',
    tokensTotal: 8_744_696_089,
    live: { onlineUsers: 246, totalRegistrations: 418 },
  };
  it('takes the figures and says when they are modelled', () => {
    expect(readFigures(answer)).toEqual({
      online: 246,
      registrations: 418,
      tokens: 8_744_696_089,
      isModelled: true,
    });
    expect(readFigures({ ...answer, dataSource: 'live' })?.isModelled).toBe(
      false
    );
    expect(readFigures({ ...answer, dataSource: undefined })?.isModelled).toBe(
      true
    );
  });
  it.each([
    null,
    'text',
    {},
    { ...answer, live: null },
    { ...answer, tokensTotal: '8' },
    { ...answer, live: { onlineUsers: -1, totalRegistrations: 418 } },
  ])('takes an unexpected answer for no answer: %j', (unexpected) => {
    expect(readFigures(unexpected)).toBeUndefined();
  });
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

describe('hint', () => {
  const setup = async () => {
    vi.useFakeTimers();
    // jsdom has no layout. Give the hint anchor a visible box in a viewport.
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(
      1024
    );
    const [note, setNote] = createSignal('В сети');
    const { container: host } = render(() => (
      <div class="rs-panel">
        <span ref={hint(() => ({ title: 'Лена', note: note() }))}>Л</span>
        <p ref={hint({ title: 'Марк', note: 'Отправлено в 10:42' })}>Привет</p>
        <button type="button">
          <i ref={hint('Ответить')} />
        </button>
      </div>
    ));
    await Promise.resolve();
    const person = host.querySelector('span')!;
    const bounds = vi
      .spyOn(person, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(120, 80, 20, 20));
    return {
      bounds,
      setNote,
      panel: host.querySelector<HTMLElement>('.rs-panel')!,
      person,
      message: host.querySelector('p')!,
      icon: host.querySelector('i')!,
    };
  };
  const shown = (element: Element) =>
    element.getAttribute('aria-describedby') === 'rs-hint'
      ? document.querySelector('#rs-hint')?.textContent
      : undefined;
  // jsdom has no PointerEvent.
  const send = (element: Element, type: string, pointerType: string) =>
    element.dispatchEvent(
      Object.assign(new MouseEvent(type, { bubbles: true, detail: 1 }), {
        pointerType,
      })
    );
  const over = (element: Element) => send(element, 'pointerover', 'mouse');

  it('opens after a short rest of the pointer and follows what it tells', async () => {
    const { person, setNote } = await setup();
    over(person);
    expect(shown(person)).toBeUndefined();
    vi.advanceTimersByTime(300);
    expect(shown(person)).toContain('В сети');
    setNote('Отошла');
    expect(shown(person)).toContain('Отошла');
    over(document.body);
    expect(shown(person)).toBeUndefined();
  });

  it('hides a hint when the anchor leaves the viewport', async () => {
    const { person, bounds } = await setup();
    over(person);
    vi.advanceTimersByTime(300);
    expect(shown(person)).toContain('В сети');
    bounds.mockReturnValue(new DOMRect(120, -30, 20, 20));
    window.dispatchEvent(new Event('resize'));
    vi.advanceTimersByTime(32);
    expect(shown(person)).toBeUndefined();
  });

  it('is one stop for Tab, walks with the arrows and closes with Escape', async () => {
    const { panel, person, message, icon } = await setup();
    expect(panel.tabIndex).toBe(0);
    expect([person.tabIndex, message.tabIndex]).toEqual([-1, -1]);
    expect(icon.dataset.hint).toBe('inside');
    const key = (name: string) =>
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key: name, bubbles: true })
      );
    panel.focus();
    key('ArrowRight');
    expect(document.activeElement).toBe(person);
    key('ArrowRight');
    key('ArrowRight');
    expect(document.activeElement).toBe(message);
    key('Escape');
    expect(shown(message)).toBeUndefined();
  });

  it('opens and closes with a tap', async () => {
    const { message } = await setup();
    const tap = () => {
      send(message, 'pointerdown', 'touch');
      send(message, 'click', 'touch');
    };
    tap();
    expect(shown(message)).toContain('Отправлено в 10:42');
    tap();
    expect(shown(message)).toBeUndefined();
  });
});
