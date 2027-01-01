import type { WorkItem } from '@app/features/work-connections/core/work';
import { t } from '@app/lib/i18n';
import GitBranchIcon from '@icon/system/regular/git-branch.svg';
import { Key } from '@solid-primitives/keyed';
import { Button, cn, Skeleton } from '@ui';
import { createSignal, For, type JSX, Show } from 'solid-js';
import { WORK_STAGES, type WorkStage } from '../core/work-stages';
import { WorkMark } from './WorkMark';

/** Cards of a stage on screen; the number beside its name counts them all. */
const STAGE_CARDS = 4;

const STAGE_TONE: Record<WorkStage, { count: string; line: string }> = {
  waiting: { count: 'bg-amber-bg text-amber-ink', line: 'bg-amber-bg' },
  working: { count: 'bg-violet-bg text-violet-ink', line: 'bg-violet-bg' },
  checking: { count: 'bg-blue-bg text-blue-ink', line: 'bg-blue-bg' },
  done: { count: 'bg-green-bg text-green-ink', line: 'bg-green-bg' },
};

export type WorkCard = {
  item: WorkItem;
  /** Who works on it, or which repository it is in. */
  source: string;
  /** How it stands, in words. */
  note?: { text: string; tone: 'muted' | 'good' | 'bad' };
  age?: string;
};

const NOTE_TONE = {
  muted: 'text-ink-muted',
  good: 'text-success-ink',
  bad: 'text-failure-ink',
} as const;

function Card(props: {
  card: WorkCard;
  stage: WorkStage;
  onOpen: () => void;
  below?: JSX.Element;
}) {
  const branch = () =>
    props.card.item.kind === 'session' ? props.card.item.branch : undefined;
  return (
    <li
      class={cn(
        'min-w-0 rounded-xl border bg-panel mercury:bg-(--color-card)',
        props.stage === 'waiting' ? 'border-amber/50' : 'border-edge-muted'
      )}
    >
      <button
        type="button"
        onClick={() => props.onOpen()}
        class="flex w-full min-w-0 flex-col gap-1.5 rounded-xl p-3 text-left outline-none hover:bg-hover focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-edge-focus"
      >
        <span class="flex w-full min-w-0 items-center gap-2 text-xs text-ink-muted">
          <WorkMark connectionId={props.card.item.connectionId} />
          <span class="min-w-0 flex-1 truncate">{props.card.source}</span>
          <Show when={props.card.age}>
            <span class="shrink-0 tabular-nums">{props.card.age}</span>
          </Show>
        </span>
        <span class="line-clamp-2 text-sm font-medium text-ink wrap-break-word">
          {props.card.item.title || t('home.untitled')}
        </span>
        <Show when={branch()}>
          {(name) => (
            <span class="flex w-full min-w-0 items-center gap-1.5 font-mono text-xs text-ink-muted">
              <GitBranchIcon class="size-3.5 shrink-0" aria-hidden="true" />
              <span class="truncate">{name()}</span>
            </span>
          )}
        </Show>
        <Show when={props.card.note}>
          {(note) => (
            <span class={cn('text-xs', NOTE_TONE[note().tone])}>
              {note().text}
            </span>
          )}
        </Show>
      </button>
      {props.below}
    </li>
  );
}

/** Work on its way from a question to done, a column for every stage. */
export function WorkStages(props: {
  stages: Record<WorkStage, WorkCard[]>;
  titles: Record<WorkStage, string>;
  /** Why a stage has no cards; undefined while that is not known yet. */
  empty: (stage: WorkStage) => string | undefined;
  /** The server has more than was loaded, so the number is a lower bound. */
  more: (stage: WorkStage) => boolean;
  below: (item: WorkItem) => JSX.Element;
  onOpen: (item: WorkItem) => void;
}) {
  return (
    <div class="@container/stages">
      <div class="grid grid-cols-1 gap-x-3 gap-y-4 @lg/stages:grid-cols-2 @4xl/stages:grid-cols-4">
        <For each={WORK_STAGES}>
          {(stage) => {
            const cards = () => props.stages[stage];
            const hidden = () => cards().length - STAGE_CARDS;
            const [all, setAll] = createSignal(false);
            return (
              <section aria-label={props.titles[stage]} class="min-w-0">
                <h3 class="flex items-center gap-2 pb-2 text-sm text-ink">
                  <span
                    class={cn(
                      'min-w-7 rounded-full px-2 py-0.5 text-center font-semibold tabular-nums',
                      STAGE_TONE[stage].count
                    )}
                  >
                    {`${cards().length}${props.more(stage) ? '+' : ''}`}
                  </span>
                  {props.titles[stage]}
                  <span
                    aria-hidden="true"
                    class={cn(
                      'h-0.5 min-w-4 flex-1 rounded-full',
                      STAGE_TONE[stage].line
                    )}
                  />
                </h3>
                <Show
                  when={cards().length > 0}
                  fallback={
                    <Show
                      when={props.empty(stage)}
                      fallback={
                        <Skeleton.Root label={t('home.loading')}>
                          <Skeleton.Box class="h-16 w-full" />
                        </Skeleton.Root>
                      }
                    >
                      {(text) => (
                        <p class="rounded-xl border border-dashed border-edge-muted p-3 text-xs text-ink-muted">
                          {text()}
                        </p>
                      )}
                    </Show>
                  }
                >
                  <ul class="flex flex-col gap-2">
                    <Key
                      each={all() ? cards() : cards().slice(0, STAGE_CARDS)}
                      by={({ item }) => item.id}
                    >
                      {(card) => (
                        <Card
                          card={card()}
                          stage={stage}
                          onOpen={() => props.onOpen(card().item)}
                          below={props.below(card().item)}
                        />
                      )}
                    </Key>
                  </ul>
                  <Show when={hidden() > 0}>
                    <Button
                      variant="ghost"
                      size="xs"
                      class="mt-1"
                      aria-expanded={all()}
                      onClick={() => setAll(!all())}
                    >
                      {all()
                        ? t('home.factoryLess')
                        : t('home.dayMore', { count: hidden() })}
                    </Button>
                  </Show>
                </Show>
              </section>
            );
          }}
        </For>
      </div>
    </div>
  );
}
