import { Route, Router } from '@solidjs/router';
import { cleanup, fireEvent, render, waitFor } from '@solidjs/testing-library';
import { createSignal } from 'solid-js';
import { afterEach, expect, it, vi } from 'vitest';
import { selectDemo } from '../../core/demoJourney';
import { DemoFinder } from '../home/DemoFinder';
import { SignupButton } from '../SignupButton';
import { createContract } from './contract';
import { createScene } from './createScene';
import { demoUrl, EXAMPLES, readPosition } from './demoLinks';
import { SceneDeck } from './SceneDeck';
import { type SceneSteps, Turn } from './turn';

afterEach(() => {
  cleanup();
  selectDemo(undefined);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

it('assigns all 55 examples unique links and ignores malformed steps', () => {
  expect(new Set(EXAMPLES.map((entry) => entry.key)).size).toBe(55);
  for (const { key } of EXAMPLES) {
    expect(key).not.toContain('undefined');
    const position = { demo: key, step: 2 };
    const url = new URL(demoUrl('/', position), window.location.origin);
    expect(readPosition(url.search)).toEqual(position);
  }
  for (const step of ['1e2', '-2', '2.5', '0', '']) {
    expect(readPosition('?demo=mail&step=' + step)).toBeUndefined();
  }
});

it('resumes a two-second step with the same 300ms left on the clock', () => {
  vi.useFakeTimers();
  let cursor!: SceneSteps;
  const [playing, setPlaying] = createSignal(false);
  const pause = () => setPlaying(false);
  function Demo() {
    const scene = createScene({ steps: 3, rest: 2, interval: 2000 });
    return <div ref={scene.ref} />;
  }
  render(() => (
    <Turn.Provider
      value={{
        playing,
        pause,
        reduced: () => false,
        done: pause,
        take: pause,
        contract: createContract(),
        register(steps) {
          cursor = steps;
        },
      }}
    >
      <Demo />
    </Turn.Provider>
  ));
  expect(cursor.index()).toBe(2);
  setPlaying(true);
  vi.advanceTimersByTime(1700);
  pause();
  expect(cursor.clock()?.remaining).toBe(300);
  vi.advanceTimersByTime(9000);
  setPlaying(true);
  vi.advanceTimersByTime(299);
  expect(cursor.index()).toBe(0);
  vi.advanceTimersByTime(1);
  expect(cursor.index()).toBe(1);
  pause();
  cursor.select(0);
  expect(cursor.clock()).toBeUndefined();
});

function mount(search = '', id: 'mail' | 'task' = 'mail') {
  window.history.replaceState(null, '', '/' + search);
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  const home = () => (
    <div id="app-scroll-root">
      <DemoFinder />
      <SignupButton event="login" login />
      <SceneDeck id={id} contract={createContract()} />
    </div>
  );
  return render(() => (
    <Router>
      <Route path="/" component={home} />
    </Router>
  ));
}

it('keeps the example and focused stepper while recording manual steps only', async () => {
  const view = mount();
  const next = await view.findByLabelText(
    'Следующий шаг',
    {},
    { timeout: 8000 }
  );
  const select = view.getByRole('combobox') as HTMLSelectElement;
  expect(window.location.search).toBe('');
  next.focus();
  fireEvent.click(next);
  await waitFor(() => expect(window.location.search).toBe('?demo=mail&step=3'));
  expect(document.activeElement).toBe(next);
  expect(select.value).toBe('0');
  expect(view.getByText('Шаг 3 из 7')).toBeTruthy();
  fireEvent.click(view.getByLabelText('С начала'));
  await waitFor(() => expect(window.location.search).toBe('?demo=mail&step=1'));
  expect(view.getByText('Шаг 1 из 7')).toBeTruthy();
});

it('keeps a created task across examples and clears it only on reset', async () => {
  const view = mount();
  const create = 'В задачу: письмо «Правки к договору»';
  const reopen = 'Открыть задачу: письмо «Правки к договору»';
  fireEvent.click(await view.findByLabelText(create, {}, { timeout: 8000 }));
  fireEvent.click(view.getByText('К письмам'));
  const select = view.getByRole('combobox');
  fireEvent.change(select, { target: { value: '1' } });
  await waitFor(
    () => expect(window.location.search).toContain('demo=mail-draft'),
    { timeout: 8000 }
  );
  fireEvent.change(select, { target: { value: '0' } });
  expect(view.getAllByLabelText(reopen)).toHaveLength(1);
  fireEvent.click(view.getByText('Сбросить изменения'));
  expect(view.getByLabelText(create)).toBeTruthy();
  expect(view.queryByLabelText(reopen)).toBeNull();
});

it('hands the finder selection to existing accounts', async () => {
  selectDemo('meeting');
  const view = mount();
  const login = view.getByText('Войти');
  fireEvent.click(view.getByText('Согласовать договор'));
  await waitFor(() =>
    expect(login.getAttribute('href')).toBe('/app/login?roxDemo=contract')
  );
  fireEvent.click(view.getByText('Разобрать входящие'));
  await waitFor(() =>
    expect(login.getAttribute('href')).toBe('/app/login?roxDemo=support')
  );
});

it('preserves manual task checklist changes across playback steps', async () => {
  const view = mount('', 'task');
  const name = 'Проверить подпись';
  const item = await view.findByRole('checkbox', { name }, { timeout: 10000 });
  fireEvent.click(item);
  expect(item.getAttribute('aria-checked')).toBe('true');
  fireEvent.click(view.getByLabelText('Предыдущий шаг'));
  expect(
    view.getByRole('checkbox', { name }).getAttribute('aria-checked')
  ).toBe('true');
});
