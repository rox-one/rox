import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { STATS_URL } from '../../core/site-links';
import { type Stop, whenSeen } from '../../primitives/motion';
import './stats-strip.css';

type Figures = {
  online: number;
  registrations: number;
  tokens: number;
  /** The site of the statistics says the same under its chart. */
  isModelled: boolean;
};

const REFRESH_MS = 30_000;

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** Reads the answer of the statistics; anything unexpected is no answer. */
export function readFigures(answer: unknown): Figures | undefined {
  const { live, tokensTotal, dataSource } = (answer ?? {}) as {
    live?: { onlineUsers?: unknown; totalRegistrations?: unknown };
    tokensTotal?: unknown;
    dataSource?: unknown;
  };
  const online = live?.onlineUsers;
  const registrations = live?.totalRegistrations;
  if (!isCount(online) || !isCount(registrations) || !isCount(tokensTotal))
    return undefined;
  return {
    online,
    registrations,
    tokens: tokensTotal,
    // Anything but a clear word that the figures are live keeps the note.
    isModelled: dataSource !== 'live',
  };
}

const whole = new Intl.NumberFormat('ru');
const short = new Intl.NumberFormat('ru', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

/** A low strip with the figures of stats.rox.one, leading there. Without an
    answer it is the same strip with words in place of the figures. */
export function StatsStrip() {
  let strip!: HTMLAnchorElement;
  const [figures, setFigures] = createSignal<Figures>();
  const [age, setAge] = createSignal(0);
  const stale = () => age() >= 2 * REFRESH_MS;
  onMount(() => {
    let lastSuccess: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending: AbortController | undefined;
    let visible = false;
    const rest = () => {
      clearTimeout(timer);
      pending?.abort();
    };
    const load = async () => {
      rest();
      if (!visible || document.hidden) return;
      if (lastSuccess !== undefined) setAge(Date.now() - lastSuccess);
      const request = new AbortController();
      pending = request;
      // A stalled request counts as a missed refresh too.
      timer = setTimeout(load, REFRESH_MS);
      try {
        const response = await fetch(
          `${STATS_URL}/api/v1/stats/overview?window=24h`,
          { signal: request.signal, credentials: 'omit', cache: 'no-store' }
        );
        if (!response.ok) return;
        const next = readFigures(await response.json());
        if (!next || request.signal.aborted) return;
        lastSuccess = Date.now();
        setFigures(next);
        setAge(0);
        clearTimeout(timer);
        timer = setTimeout(load, REFRESH_MS);
      } catch {
        // Keep the last confirmed figures, with their original timestamp.
      }
    };
    const stop: Stop = whenSeen(
      strip,
      () => {
        visible = true;
        void load();
      },
      {
        leave: () => {
          visible = false;
          rest();
        },
      }
    );
    document.addEventListener('visibilitychange', load);
    onCleanup(() => {
      document.removeEventListener('visibilitychange', load);
      stop();
      rest();
    });
  });
  const items = (known: Figures) => [
    { value: whole.format(known.online), name: 'в сети' },
    { value: whole.format(known.registrations), name: 'регистраций' },
    { value: short.format(known.tokens), name: 'токенов за 24 часа' },
  ];
  return (
    <a
      ref={strip}
      class="rx-stats"
      href={STATS_URL}
      target="_blank"
      rel="noopener noreferrer"
    >
      <Show
        when={figures()}
        fallback={
          <span class="rx-stats-words">
            Кто в сети, сколько регистраций и токенов за сутки
          </span>
        }
      >
        {(known) => (
          <>
            <Show when={known().isModelled}>
              <small>Расчётные данные</small>
            </Show>
            <Show when={stale()}>
              <small>Обновлено {Math.floor(age() / 60_000)} мин назад</small>
            </Show>
            <Show when={!known().isModelled && !stale()}>
              <i class="rx-stats-dot" aria-hidden="true" />
            </Show>
            <For each={items(known())}>
              {(item) => (
                <span class="rx-stats-figure">
                  <b>{item.value}</b> {item.name}
                </span>
              )}
            </For>
          </>
        )}
      </Show>
      <span class="rx-stats-more">Статистика</span>
    </a>
  );
}
