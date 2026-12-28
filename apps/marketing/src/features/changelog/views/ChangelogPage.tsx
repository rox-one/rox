import { useLocation, useNavigate } from '@solidjs/router';
import {
  batch,
  createEffect,
  createMemo,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
} from 'solid-js';
import { setPageSeo } from '../../../app/utils/utilSeo';
import {
  CHANGE_AREAS,
  CHANGE_KINDS,
  type ChangeFilter,
  type Changelog,
  type ChangelogDay,
  countChanges,
  formatDay,
  groupEntries,
  KIND_LABELS,
  matches,
  parseFilter,
  releaseDay,
} from '../core/changelog';
import published from '../data/changelog.json';
import historyAreas from '../data/history-areas.json';
import './changelog.css';

const HISTORY = import.meta.glob<{ default: ChangelogDay[] }>(
  '../data/history/*.json'
);
const historyPath = (month: string) => `../data/history/${month}.json`;
/** Newest month first: the order in which the page loads them. */
const HISTORY_MONTHS = Object.keys(HISTORY).sort().reverse();
/** Load the next month well before the reader reaches the end of the list. */
const AHEAD = '1200px 0px';

const DAYS = (published as Changelog).releases
  .filter((release) => release.entries.length > 0)
  .map(releaseDay);
const isEmpty = DAYS.length === 0 && HISTORY_MONTHS.length === 0;

const USED_AREAS = CHANGE_AREAS.filter(
  (area) =>
    historyAreas.includes(area) ||
    DAYS.some((day) => day.entries.some((entry) => entry.areas.includes(area)))
);

/** The older months, added one by one to the end of the list. */
function createHistory() {
  const [days, setDays] = createSignal<ChangelogDay[]>([]);
  const [loaded, setLoaded] = createSignal(0);
  const [failed, setFailed] = createSignal(false);
  const next = () => HISTORY_MONTHS[loaded()];
  let pending: Promise<void> | undefined;

  const load = async (month: string) => {
    setFailed(false);
    const older = await HISTORY[month]().catch(() => undefined);
    // Cleared first: the update below may ask for the next month at once.
    pending = undefined;
    batch(() => {
      if (!older) return setFailed(true);
      setDays((known) => [...known, ...older.default]);
      setLoaded((count) => count + 1);
    });
  };
  const loadNext = async (): Promise<void> => {
    const month = next();
    if (!month) return;
    pending ??= load(month);
    await pending;
  };
  return { days, failed, loadNext, next };
}

function Day(props: { day: ChangelogDay; filter: ChangeFilter }) {
  const entries = createMemo(() =>
    props.day.entries.filter((entry) => matches(entry, props.filter))
  );
  return (
    <Show when={entries().length > 0}>
      <article
        class="changelog-day"
        id={props.day.id}
        aria-labelledby={`${props.day.id}-title`}
      >
        <header>
          <h2 id={`${props.day.id}-title`}>
            <a href={`#${props.day.id}`}>
              <time dateTime={props.day.date}>{formatDay(props.day.date)}</time>
            </a>
          </h2>
          <p>{countChanges(entries().length)}</p>
        </header>
        <div>
          <For each={groupEntries(entries(), props.filter.area)}>
            {(group) => (
              <section class="changelog-area">
                <h3>{group.area}</h3>
                <div>
                  <For each={group.kinds}>
                    {({ kind, entries }) => (
                      <div class="changelog-group">
                        <h4 data-kind={kind}>{KIND_LABELS[kind]}</h4>
                        <ul>
                          <For each={entries}>
                            {(entry) => (
                              <li>
                                <strong>
                                  {entry.text ? `${entry.title}.` : entry.title}
                                </strong>{' '}
                                {entry.text}{' '}
                                <small>
                                  {entry.areas
                                    .filter((area) => area !== group.area)
                                    .join(', ')}
                                </small>
                              </li>
                            )}
                          </For>
                        </ul>
                      </div>
                    )}
                  </For>
                </div>
              </section>
            )}
          </For>
        </div>
      </article>
    </Show>
  );
}

export default function ChangelogPage() {
  setPageSeo({
    title: 'Changelog · Rox',
    description:
      'Новые возможности, улучшения и исправления Rox по датам и разделам приложения.',
    path: '/changelog',
    lang: 'ru',
    // An empty page has nothing to offer in search results.
    noindex: isEmpty,
  });

  const location = useLocation();
  const navigate = useNavigate();
  // The router's own search setter loses the path when the address has a hash.
  const setFilter = (key: 'type' | 'area', value: string) => {
    const params = new URLSearchParams(location.search);
    if (value) params.set(key, value);
    else params.delete(key);
    const query = params.toString();
    navigate(location.pathname + (query && `?${query}`), {
      replace: true,
      scroll: false,
    });
  };
  const filter = createMemo(() => parseFilter(location.search));
  const history = createHistory();
  const isFound = createMemo(() =>
    [...DAYS, ...history.days()].some((day) =>
      day.entries.some((entry) => matches(entry, filter()))
    )
  );
  let kindFilter!: HTMLSelectElement;
  let end!: HTMLDivElement;

  onMount(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) void history.loadNext();
      },
      { root: end.closest('#app-scroll-root'), rootMargin: AHEAD }
    );
    onCleanup(() => observer.disconnect());
    // Observing again reports whether the end is still near the screen, so a
    // short month or a strict filter does not stop the loading.
    createEffect(() => {
      observer.disconnect();
      if (history.next() && !history.failed()) observer.observe(end);
    });
  });

  // The page scrolls inside its own container and renders after the browser
  // has looked for the target of the link. An older day has to load first.
  onMount(async () => {
    const id = location.hash.slice(1);
    const target = () => document.getElementById(id);
    const month = historyPath(id.slice(0, 7));
    const isAhead = () => (history.next() ?? '') >= month;
    while (id && !target() && isAhead() && !history.failed())
      await history.loadNext();
    target()?.scrollIntoView();
  });

  return (
    <div class="rx changelog" lang="ru">
      <header>
        <h1>Changelog</h1>
        <p>Новые возможности, улучшения и исправления.</p>
      </header>

      <Show
        when={!isEmpty}
        fallback={
          <section class="changelog-empty">
            <h2>Скоро здесь появится первая запись</h2>
            <p>
              Изменение попадает сюда, когда оно уже работает в приложении.
              Готовое, но не выпущенное мы не показываем.
            </p>
          </section>
        }
      >
        <div class="changelog-filters" role="group" aria-label="Фильтры">
          <select
            ref={kindFilter}
            aria-label="Вид изменения"
            onChange={(event) => setFilter('type', event.currentTarget.value)}
          >
            <option value="">Все изменения</option>
            <For each={CHANGE_KINDS}>
              {(kind) => (
                <option value={kind} selected={filter().kind === kind}>
                  {KIND_LABELS[kind]}
                </option>
              )}
            </For>
          </select>
          <select
            aria-label="Раздел"
            onChange={(event) => setFilter('area', event.currentTarget.value)}
          >
            <option value="">Все разделы</option>
            <For each={USED_AREAS}>
              {(area) => (
                <option value={area} selected={filter().area === area}>
                  {area}
                </option>
              )}
            </For>
          </select>
        </div>

        <For each={DAYS}>{(day) => <Day day={day} filter={filter()} />}</For>
        <For each={history.days()}>
          {(day) => <Day day={day} filter={filter()} />}
        </For>
      </Show>

      <div class="changelog-end" ref={end} aria-live="polite">
        <Show when={history.failed()}>
          <p>Не удалось загрузить более ранние изменения.</p>
          <button type="button" onClick={() => void history.loadNext()}>
            Попробовать снова
          </button>
        </Show>
        <Show when={!isEmpty && !history.next() && !isFound()}>
          <h2>Таких изменений пока нет</h2>
          <p>Попробуйте другой раздел или другой вид изменений.</p>
          <button
            type="button"
            onClick={() => {
              navigate(location.pathname, { replace: true, scroll: false });
              // The button disappears with the message.
              kindFilter.focus();
            }}
          >
            Показать все изменения
          </button>
        </Show>
      </div>
    </div>
  );
}
