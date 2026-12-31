import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { STATS_URL } from '../../core/site-links';
import { Roll } from '../../motion/Roll';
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
  onMount(() => {
    const cancelled = new AbortController();
    const load = async () => {
      // Nobody looks at a tab in the background.
      if (document.hidden) return;
      try {
        const response = await fetch(
          `${STATS_URL}/api/v1/stats/overview?window=24h`,
          { signal: cancelled.signal, credentials: 'omit' }
        );
        if (!response.ok) return;
        const next = readFigures(await response.json());
        if (next) setFigures(next);
      } catch {
        // The strip keeps what it shows; the page does not depend on it.
      }
    };
    let timer: ReturnType<typeof setInterval> | undefined;
    const rest = () => clearInterval(timer);
    const stop: Stop = whenSeen(
      strip,
      () => {
        void load();
        rest();
        timer = setInterval(load, REFRESH_MS);
      },
      { leave: rest }
    );
    onCleanup(() => {
      stop();
      rest();
      cancelled.abort();
    });
  });
  /** Every figure keeps its place, so that it counts on from the last one. */
  const items: readonly {
    value: (known: Figures) => number;
    format: (value: number) => string;
    name: string;
  }[] = [
    { value: (known) => known.online, format: whole.format, name: 'в сети' },
    {
      value: (known) => known.registrations,
      format: whole.format,
      name: 'регистраций',
    },
    {
      value: (known) => known.tokens,
      format: short.format,
      name: 'токенов за сутки',
    },
  ];
  return (
    <a
      ref={strip}
      class="rx-stats"
      href={STATS_URL}
      target="_blank"
      rel="noopener noreferrer"
    >
      <i class="rx-stats-dot" />
      <Show
        when={figures()}
        fallback={
          <span class="rx-stats-words">
            Сколько людей в сети и токенов за сутки, в прямом эфире
          </span>
        }
      >
        {(known) => (
          <For each={items}>
            {(item) => (
              <span class="rx-stats-figure">
                <b>
                  <Roll
                    value={item.value(known())}
                    format={item.format}
                    from={0.9}
                    step={1}
                  />
                </b>{' '}
                {item.name}
              </span>
            )}
          </For>
        )}
      </Show>
      <span class="rx-stats-more">Статистика</span>
    </a>
  );
}
