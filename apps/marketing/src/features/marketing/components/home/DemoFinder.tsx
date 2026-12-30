import { createSignal, For, Show } from 'solid-js';
import { EXAMPLES, restoreDemoScroll, useOpenDemo } from '../scenes/demoLinks';
import './demo-finder.css';

const SHORTCUTS = [
  { title: 'Разобрать входящие', demo: 'mail', step: 2 },
  { title: 'Согласовать договор', demo: 'task-mail', step: 6 },
  { title: 'Подвести итоги встречи', demo: 'meeting', step: 5 },
];

export function DemoFinder() {
  const [query, setQuery] = createSignal('');
  const open = useOpenDemo();
  restoreDemoScroll();
  const terms = () => query().trim().toLowerCase().split(/\s+/);
  const matches = (title: string) =>
    terms().every((word) => title.toLowerCase().includes(word));
  const results = () => {
    const shortcuts = SHORTCUTS.filter((item) => matches(item.title));
    if (!query().trim()) return shortcuts;
    const others = EXAMPLES.filter(
      (item) =>
        matches(item.title) && !shortcuts.some((s) => s.demo === item.key)
    );
    return [
      ...shortcuts,
      ...others.map(({ key, title }) => ({ demo: key, title, step: 1 })),
    ];
  };
  return (
    <div class="rx-demo-finder" role="search" aria-label="Примеры работы">
      <input
        type="search"
        aria-label="Найти пример по задаче"
        placeholder="Что хотите сделать?"
        value={query()}
        onInput={(event) => setQuery(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.isComposing) return;
          const first = results()[0];
          if (first) open(first);
        }}
      />
      <div class="rx-demo-results">
        <For each={results()}>
          {(item) => (
            <button type="button" onClick={() => open(item)}>
              {item.title}
            </button>
          )}
        </For>
        <Show when={!results().length}>
          <span role="status">Совпадений нет. Все примеры доступны ниже.</span>
        </Show>
      </div>
    </div>
  );
}
