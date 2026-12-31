import { formatLocale, interfaceLanguage, t } from '@app/lib/i18n';
import { useUserId } from '@core/context/user';
import { debouncedDependent } from '@core/util/debounce';
import { fireAndForget } from '@core/util/fireAndForget';
import { thrownResultErrorHasCode } from '@core/util/result';
import {
  infiniteQueryOptions,
  queryOptions,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/solid-query';
import { Button } from '@ui';
import { Skeleton } from '@ui/components/Skeleton';
import { createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import {
  archiveSearchQuery,
  createArchiveContinuation,
  getImportedArchive,
  type ImportedArchiveMessage,
  listImportedArchives,
} from '../../core/imported-archives';

const text = (ru: string, en: string) =>
  interfaceLanguage() === 'en' ? en : ru;

function sourceName(source: string) {
  switch (source.toLowerCase()) {
    case 'claude-code':
      return 'Claude Code';
    case 'claude':
      return 'Claude';
    case 'codex':
      return 'Codex';
    case 'chatgpt':
      return 'ChatGPT';
    case 'cursor':
      return 'Cursor';
    case 'gemini':
      return 'Gemini';
    case 'gemini-cli':
      return 'Gemini CLI';
    default:
      return source;
  }
}

function createArchiveDateFormatter(includeTime = false) {
  return createMemo(
    () =>
      new Intl.DateTimeFormat(formatLocale(), {
        dateStyle: 'medium',
        timeStyle: includeTime ? 'short' : undefined,
      })
  );
}

function ArchiveTime(props: { value: string; formatter: Intl.DateTimeFormat }) {
  return (
    <time datetime={props.value} class="shrink-0 tabular-nums">
      {props.formatter.format(new Date(props.value))}
    </time>
  );
}

function importedArchivesOptions(
  ownerId: string | undefined,
  search: string | undefined
) {
  return infiniteQueryOptions({
    queryKey: ['imported-agent-archives', ownerId, search],
    enabled: Boolean(ownerId) && search !== undefined,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      listImportedArchives(search ?? '', pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
  });
}

function importedArchiveOptions(ownerId: string | undefined, id: string) {
  return queryOptions({
    queryKey: ['imported-agent-archive', ownerId, id],
    enabled: Boolean(ownerId),
    queryFn: ({ signal }) => getImportedArchive(id, signal),
    retry: false,
  });
}

export function ImportedArchives(props: {
  view: 'live' | 'archived';
  search: string;
  onOpen: (id: string) => void;
}) {
  const ownerId = useUserId();
  const formatDate = createArchiveDateFormatter();
  const requested = createMemo(() =>
    archiveSearchQuery(props.view, props.search)
  );
  const search = debouncedDependent(requested, 250);
  const query = useInfiniteQuery(() =>
    importedArchivesOptions(ownerId(), search())
  );
  const pending = () => requested() !== search() || query.isPending;
  const items = createMemo(() =>
    pending() ? [] : (query.data?.pages.flatMap((page) => page.items) ?? [])
  );

  return (
    <Show when={requested() !== undefined}>
      <section
        class="flex flex-col gap-1"
        aria-label={text('Импортированные диалоги', 'Imported conversations')}
        aria-busy={pending() || query.isFetchingNextPage}
      >
        <h2 class="px-2 py-1.5 text-xs font-medium text-ink-muted">
          {text('Импортированные диалоги', 'Imported conversations')}
        </h2>
        <Show when={pending()}>
          <Skeleton.Root
            label={t('agentsView.loadingArchives')}
            class="flex flex-col gap-2 px-2 py-1"
          >
            <Skeleton.Line size="sm" width="3/4" />
            <Skeleton.Line size="xs" width="2/5" />
          </Skeleton.Root>
        </Show>
        <For each={items()}>
          {(item) => (
            <button
              type="button"
              class="min-w-0 rounded-md px-2 py-1.5 text-left hover:bg-hover focus-visible:bg-hover"
              onClick={() => props.onOpen(item.id)}
            >
              <span class="block truncate text-sm text-ink">{item.title}</span>
              <span class="flex flex-wrap items-baseline justify-between gap-x-2 text-xs text-ink-muted">
                <span class="min-w-0 wrap-anywhere">
                  {text('Архив', 'Archived')} · {sourceName(item.source)}
                </span>
                <ArchiveTime value={item.updatedAt} formatter={formatDate()} />
              </span>
            </button>
          )}
        </For>
        <Show when={!pending() && !query.error && items().length === 0}>
          <p class="px-2 py-1.5 text-xs text-ink-muted">
            {requested()
              ? text(
                  `В импортированных диалогах ничего не найдено по запросу «${requested()}».`,
                  `No imported conversations match “${requested()}”.`
                )
              : text(
                  'Импортированных диалогов пока нет.',
                  'No imported conversations yet.'
                )}
          </p>
        </Show>
        <Show when={!pending() && query.error}>
          <p role="alert" class="px-2 text-xs text-ink-muted">
            {text('Не удалось загрузить архив.', 'Could not load archives.')}
          </p>
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              fireAndForget(
                query.isFetchNextPageError
                  ? query.fetchNextPage()
                  : query.refetch(),
                'agents-view'
              )
            }
          >
            {t('agentWork.retryLoading')}
          </Button>
        </Show>
        <Show when={!pending() && !query.error && query.hasNextPage}>
          <Button
            size="sm"
            variant="ghost"
            disabled={query.isFetchingNextPage}
            onClick={() => fireAndForget(query.fetchNextPage(), 'agents-view')}
          >
            {t('agentWork.loadMoreActivity')}
          </Button>
        </Show>
      </section>
    </Show>
  );
}

function messageRole(role: ImportedArchiveMessage['role']) {
  switch (role) {
    case 'user':
      return text('Пользователь', 'User');
    case 'assistant':
      return text('Ассистент', 'Assistant');
    case 'system':
      return text('Система', 'System');
    case 'tool':
      return text('Инструмент', 'Tool');
  }
}

/** Transcript text must never pass through the live chat's markup renderer. */
function ArchiveTranscript(props: {
  messages: ImportedArchiveMessage[];
  formatDate: Intl.DateTimeFormat;
}) {
  return (
    <ol
      class="divide-y divide-edge-muted"
      aria-label={text('Сообщения из архива', 'Archived messages')}
    >
      <For each={props.messages}>
        {(message) => (
          <li class="py-3">
            <div class="flex flex-wrap items-baseline justify-between gap-x-3 text-xs text-ink-muted">
              <span class="font-medium">{messageRole(message.role)}</span>
              <Show when={message.createdAt}>
                {(timestamp) => (
                  <ArchiveTime
                    value={timestamp()}
                    formatter={props.formatDate}
                  />
                )}
              </Show>
            </div>
            <p class="mt-1 wrap-anywhere whitespace-pre-wrap text-sm text-ink">
              {message.content}
            </p>
          </li>
        )}
      </For>
    </ol>
  );
}

export function ImportedArchiveDetail(props: {
  id: string;
  onBack: () => void;
  onContinue: (sessionId: string) => void;
}) {
  const ownerId = useUserId();
  const formatDate = createArchiveDateFormatter(true);
  const query = useQuery(() => importedArchiveOptions(ownerId(), props.id));
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  const start = createArchiveContinuation(props.id, controller.signal);
  const [starting, setStarting] = createSignal(false);
  const [failed, setFailed] = createSignal(false);
  const [started, setStarted] = createSignal<string>();
  const openContinuation = async () => {
    if (starting()) return;
    const completed = started();
    if (completed) {
      props.onContinue(completed);
      return;
    }
    setStarting(true);
    setFailed(false);
    try {
      const sessionId = await start();
      if (!sessionId || controller.signal.aborted) return;
      setStarted(sessionId);
      props.onContinue(sessionId);
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      if (!controller.signal.aborted) setStarting(false);
    }
  };

  return (
    <article class="min-h-0 flex-1 overflow-y-auto px-4 pt-[calc(var(--mobile-content-inset-top,0px)+0.75rem)] pb-6 sm:px-6">
      <div class="mx-auto max-w-3xl">
        <Button variant="ghost" size="sm" onClick={props.onBack}>
          {text('К списку архивов', 'Back to archives')}
        </Button>
        <Show when={query.isPending}>
          <Skeleton.Root
            label={t('common.loadingConversation')}
            class="flex flex-col gap-3 py-3"
          >
            <Skeleton.Line size="title" width="3/5" />
            <Skeleton.Line size="sm" width="2/5" />
            <Skeleton.Line width="full" />
            <Skeleton.Line width="2/3" />
          </Skeleton.Root>
        </Show>
        <Show when={query.error}>
          {(error) => (
            <div class="py-3 text-sm text-ink-muted">
              <Show
                when={thrownResultErrorHasCode(error(), 'NOT_FOUND')}
                fallback={
                  <>
                    <p role="alert">
                      {text(
                        'Не удалось загрузить диалог.',
                        'Could not load the conversation.'
                      )}
                    </p>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        fireAndForget(query.refetch(), 'agents-view')
                      }
                    >
                      {t('agentWork.retryLoading')}
                    </Button>
                  </>
                }
              >
                <p role="alert">
                  {text(
                    'Архивный диалог недоступен.',
                    'This archived conversation is unavailable.'
                  )}
                </p>
              </Show>
            </div>
          )}
        </Show>
        <Show when={query.isPending ? undefined : query.data}>
          {(archive) => (
            <>
              <header class="my-3 flex flex-col items-start gap-2 border-b border-edge-muted pb-4">
                <p class="text-xs font-medium text-ink-muted">
                  {sourceName(archive().source)} ·{' '}
                  {text('Архив · только чтение', 'Archive · read only')}
                </p>
                <h1 class="wrap-anywhere text-xl font-semibold text-ink">
                  {archive().title}
                </h1>
                <dl class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
                  <div>
                    <dt class="inline">{text('Начат: ', 'Started: ')}</dt>
                    <dd class="inline">
                      <ArchiveTime
                        value={archive().createdAt}
                        formatter={formatDate()}
                      />
                    </dd>
                  </div>
                  <div>
                    <dt class="inline">{text('Обновлён: ', 'Updated: ')}</dt>
                    <dd class="inline">
                      <ArchiveTime
                        value={archive().updatedAt}
                        formatter={formatDate()}
                      />
                    </dd>
                  </div>
                  <div>
                    <dt class="inline">
                      {text('Импортирован: ', 'Imported: ')}
                    </dt>
                    <dd class="inline">
                      <ArchiveTime
                        value={archive().archivedAt}
                        formatter={formatDate()}
                      />
                    </dd>
                  </div>
                </dl>
                <p class="text-sm text-ink-muted">
                  {text(
                    'Продолжение откроет новый диалог Rox со ссылкой на архив. Архив не изменится.',
                    'Continuing opens a new Rox conversation linked to this archive. The archive stays unchanged.'
                  )}
                </p>
                <Button
                  size="sm"
                  loading={starting()}
                  onClick={() =>
                    fireAndForget(openContinuation(), 'agents-view')
                  }
                >
                  {started()
                    ? text('Открыть новый диалог', 'Open new conversation')
                    : text('Продолжить в Rox', 'Continue in Rox')}
                </Button>
                <Show when={failed()}>
                  <p role="alert" class="text-sm text-ink-muted">
                    {text(
                      'Не удалось открыть диалог. Попробуйте ещё раз.',
                      'Could not open the conversation. Try again.'
                    )}
                  </p>
                </Show>
              </header>
              <Show
                when={archive().messages.length > 0}
                fallback={
                  <p class="text-sm text-ink-muted">
                    {text(
                      'В архиве нет сообщений.',
                      'There are no messages in this archive.'
                    )}
                  </p>
                }
              >
                <ArchiveTranscript
                  messages={archive().messages}
                  formatDate={formatDate()}
                />
              </Show>
            </>
          )}
        </Show>
      </div>
    </article>
  );
}
