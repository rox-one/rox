import { fireAndForget } from '@core/util/fireAndForget';
import SearchIcon from '@icon/system/regular/magnifying-glass.svg';
import { Skeleton } from '@ui/components/Skeleton';
import { createEffect, createSignal, For, Show } from 'solid-js';
import { ContinueButton } from '../components/controls';
import { ToolTile } from '../components/tool-tile';
import { type Tool, useOnboardingContext } from '../context/onboarding-context';
import {
  readPendingConnectors,
  savePendingConnectors,
} from '../primitives/flow-storage';
import { orderOnboardingTools } from '../primitives/tools';

/** Uses the same searchable, paginated catalog and hosted connection flow as Settings. */
export function ToolsStep(props: { onContinue: () => void }) {
  const context = useOnboardingContext();
  const catalog = context.createToolCatalog();
  const connected = context.createConnectedTools({ poll: true });
  const entries = () => orderOnboardingTools(catalog.entries());
  const [busy, setBusy] = createSignal<string>();
  // Hosted OAuth finishes out of band, so a connection counts once polling
  // reports a tool this step started connecting. Kept in session storage
  // because GitHub's web OAuth reloads the page before its link lands.
  const [pending, setPending] = createSignal(readPendingConnectors());
  createEffect(() => savePendingConnectors(pending()));
  createEffect(() => {
    const landed = [...pending()].filter(
      (slug) => connected.state(slug) === 'connected'
    );
    if (landed.length === 0) return;
    for (const slug of landed)
      context.track('onboarding_v4_connector_connected', { connector: slug });
    setPending((set) => new Set([...set].filter((s) => !landed.includes(s))));
  });

  const connect = async (tool: Tool) => {
    if (
      busy() ||
      !['available', 'disabled'].includes(connected.state(tool.slug))
    )
      return;
    setBusy(tool.slug);
    setPending((set) => new Set(set).add(tool.slug));
    try {
      await context.connectTool(tool);
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <div class="flex flex-col gap-7">
      <search>
        <label class="flex items-center gap-3 rounded-full border border-edge bg-surface-2 px-5 py-3.5 shadow-[0_1px_2px_rgba(35,43,53,0.04)] transition-[border-color,box-shadow,background-color] duration-150 hover:border-ink/25 focus-within:border-ink/45 focus-within:ring-2 focus-within:ring-ink/10 motion-reduce:transition-none">
          <SearchIcon aria-hidden="true" class="size-5 shrink-0 text-ink/40" />
          <input
            type="search"
            aria-label="Поиск интеграций и MCP"
            placeholder="Поиск интеграций и MCP"
            autocorrect="off"
            autocapitalize="none"
            spellcheck={false}
            enterkeyhint="search"
            value={catalog.search()}
            onInput={(event) => catalog.setSearch(event.currentTarget.value)}
            class="obf-input min-w-0 flex-1 bg-transparent font-[Inter_Variable] text-base font-normal text-ink outline-none placeholder:text-ink-placeholder"
          />
        </label>
      </search>
      <div role="region" aria-label="Доступные интеграции" class="px-1 py-1">
        <div class="grid grid-cols-3 gap-x-2 gap-y-5 sm:grid-cols-4">
          <For each={entries()}>
            {(tool) => (
              <ToolTile
                tool={tool}
                busy={busy() === tool.slug}
                disabled={
                  busy() !== undefined ||
                  ['loading', 'error'].includes(connected.state(tool.slug))
                }
                state={connected.state(tool.slug)}
                onConnect={() => fireAndForget(connect(tool), 'onboarding')}
              />
            )}
          </For>
        </div>
        <Show
          when={entries().some(
            (tool) => connected.state(tool.slug) === 'error'
          )}
        >
          <p
            role="alert"
            class="mt-4 rounded-2xl border border-failure/25 bg-failure-bg/25 px-5 py-4 text-center text-sm text-ink-muted"
          >
            Не удалось проверить некоторые подключения.{' '}
            <button
              type="button"
              class="rounded-sm font-medium text-ink underline underline-offset-4 transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              onClick={connected.retry}
            >
              Повторить проверку подключений
            </button>
          </p>
        </Show>
        <Show
          when={
            entries().some((tool) => tool.slug === 'github') &&
            connected.state('github') === 'connected'
          }
        >
          <p class="mt-4 rounded-2xl border border-edge bg-surface-1/80 px-5 py-4 text-center text-sm text-ink-muted">
            GitHub подключён. Выберите репозитории для синхронизации с Rox.{' '}
            <button
              type="button"
              class="rounded-sm font-medium text-ink underline underline-offset-4 transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              onClick={context.configureGithubRepositories}
            >
              Настроить репозитории GitHub
            </button>
          </p>
        </Show>
        <Show when={catalog.failed()}>
          <p
            role="alert"
            class="mt-4 rounded-2xl border border-failure/25 bg-failure-bg/25 px-5 py-6 text-center text-sm text-ink-muted"
          >
            Не удалось загрузить интеграции.{' '}
            <button
              type="button"
              class="rounded-sm font-medium text-ink underline underline-offset-4 transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              onClick={catalog.retry}
            >
              Попробовать снова
            </button>
          </p>
        </Show>
        <Show when={catalog.fetching()}>
          <Skeleton.Root
            label="Загружаем интеграции"
            class="grid grid-cols-3 gap-x-2 gap-y-5 sm:grid-cols-4"
          >
            <For each={[0, 1, 2, 3, 4, 5, 6, 7]}>
              {() => (
                <span class="flex flex-col items-center gap-3 p-2">
                  <Skeleton.Box class="size-20 rounded-[22px]" />
                  <Skeleton.Line size="xs" width={64} />
                </span>
              )}
            </For>
          </Skeleton.Root>
        </Show>
        <Show
          when={
            !catalog.fetching() &&
            !catalog.failed() &&
            entries().length === 0 &&
            !catalog.hasMore()
          }
        >
          <p class="mt-4 rounded-2xl border border-edge-muted bg-surface-1/80 px-5 py-8 text-center text-sm text-ink-muted">
            По запросу «{catalog.search()}» интеграций не найдено. Попробуйте
            другое название.
          </p>
        </Show>
        <Show when={catalog.hasMore()}>
          <button
            type="button"
            disabled={catalog.fetching()}
            onClick={catalog.loadMore}
            class="mx-auto mt-5 block rounded-full border border-edge bg-surface px-5 py-2.5 text-sm font-normal text-ink-muted transition-colors duration-150 hover:border-ink/25 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-40 motion-reduce:transition-none"
          >
            Показать ещё
          </button>
        </Show>
      </div>
      <div class="sticky bottom-0 z-10 -mx-2 bg-linear-to-t from-surface from-75% to-transparent px-2 pt-3 pb-[var(--safe-bottom,0px)]">
        <ContinueButton
          disabled={busy() !== undefined}
          onClick={props.onContinue}
        />
      </div>
    </div>
  );
}
