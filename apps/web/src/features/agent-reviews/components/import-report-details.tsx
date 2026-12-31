import { t } from '@app/lib/i18n';
import { ScrollIndicators } from '@core/component/VerticalScrollIndicators';
import type { NotionImportReport } from '@queries/import';
import { cn } from '@ui/utils/classname';
import { createMemo, createSignal, For, type JSX, Show } from 'solid-js';
import {
  type CountNoun,
  countLabel,
  type ImportReportItem,
  omissionCountLabel,
  omissionNoun,
  omissionTotals,
  type ReviewOmission,
} from '../core/import-plan';

type Details = NonNullable<NotionImportReport['details']>;

const CHOICES_BY_KIND = [
  {
    kind: 'left_out',
    get label() {
      return t('agentReviews.leftOutByPlan');
    },
  },
  {
    kind: 'excluded',
    get label() {
      return t('agentReviews.excludedInReview');
    },
  },
] satisfies { kind: ReviewOmission['kind']; label: string }[];

function Disclosure(props: {
  label: string;
  failure?: boolean;
  expanded?: boolean;
  children: JSX.Element;
}) {
  return (
    <details
      open={props.failure || props.expanded}
      class="min-w-0 text-xs text-ink-muted"
    >
      <summary
        class={cn(
          'min-h-8 content-center font-medium touch:min-h-11',
          props.failure ? 'text-failure' : 'text-ink'
        )}
      >
        {props.label}
      </summary>
      <div class="flex min-w-0 flex-col gap-2 pb-2 pl-3 wrap-break-word">
        {props.children}
      </div>
    </details>
  );
}

function SampleHint(props: { shown: number; total: number; noun: CountNoun }) {
  return (
    <Show when={props.shown < props.total}>
      <p>
        {t('agentReviews.showingOf', {
          shown: props.shown,
          what: countLabel(props.noun, props.total),
        })}
      </p>
    </Show>
  );
}

function OmissionList(props: {
  items: ReviewOmission[];
  totals: ReturnType<typeof omissionTotals>;
}) {
  return (
    <>
      <ul class="list-disc space-y-2 pl-4">
        <For each={props.items}>
          {({ item }) => (
            <li>
              <span class="text-ink">
                {item.title || t('agentReviews.untitled')}
              </span>
              <Show when={item.reason}>{(reason) => <p>{reason()}</p>}</Show>
            </li>
          )}
        </For>
      </ul>
      <SampleHint
        shown={props.items.length}
        total={props.totals.total}
        noun={omissionNoun(props.totals)}
      />
    </>
  );
}

function PartialWrites(props: { confirmed: NotionImportReport['confirmed'] }) {
  const rows = () => props.confirmed?.partialDatabaseRows ?? 0;
  const tasks = () => props.confirmed?.partialTasks ?? 0;
  return (
    <>
      <Show when={rows() > 0}>
        <p>{t('agentReviews.partialRows', { count: rows() })}</p>
      </Show>
      <Show when={tasks() > 0}>
        <p>{t('agentReviews.partialTasks', { count: tasks() })}</p>
      </Show>
    </>
  );
}

function ReportScroller(props: { children: JSX.Element }) {
  const [scrollRef, setScrollRef] = createSignal<HTMLElement>();
  return (
    <div class="relative min-w-0 shrink-0">
      <section
        ref={setScrollRef}
        aria-label={t('agentReviews.importReport')}
        class="max-h-[40dvh] min-w-0 overflow-y-auto"
      >
        <div>{props.children}</div>
      </section>
      <ScrollIndicators scrollRef={scrollRef} appearance="gradient" />
    </div>
  );
}

/** Expandable outcome details shared by the thread card and full review. */
export function ImportReportDetails(props: {
  details: Details;
  failures: ImportReportItem[];
  failureCount: number;
  confirmed: NotionImportReport['confirmed'];
  error: string | null;
}) {
  const views = () =>
    props.details.viewChanges.flatMap((database) =>
      database.views.map((view) => ({ database: database.title, view }))
    );
  const choices = createMemo(() =>
    CHOICES_BY_KIND.map((choice) => ({
      get label() {
        return choice.label;
      },
      totals: omissionTotals(props.details, choice.kind),
      items: props.details.notImported.filter(
        (entry) => entry.kind === choice.kind
      ),
    }))
  );
  const omissions = createMemo(() =>
    props.details.notes.filter((note) => note.kind === 'omitted')
  );
  const otherNotes = createMemo(() =>
    props.details.notes.filter((note) => note.kind !== 'omitted')
  );
  const reviewed = () => omissionTotals(props.details);
  const needsYou = () => omissionTotals(props.details, 'by_hand');
  const byHandItems = createMemo(() =>
    props.details.notImported.filter((choice) => choice.kind === 'by_hand')
  );
  const omitted = () =>
    props.details.noteCounts?.find((entry) => entry.kind === 'omitted') ?? {
      count: omissions().reduce((count, note) => count + note.count, 0),
      lines: omissions().length,
    };
  const otherCount = () =>
    props.details.noteCounts
      ?.filter((entry) => entry.kind !== 'omitted')
      .reduce((total, entry) => total + entry.lines, 0) ?? otherNotes().length;
  const viewCount = () => props.details.viewCount ?? views().length;
  const shownViewChanges = () =>
    views().reduce((total, entry) => total + entry.view.changes.length, 0);
  const tabCount = () =>
    props.details.tabChoiceCount ?? props.details.tabChoices.length;
  const needsAttention = () =>
    props.failureCount > 0 ||
    Boolean(
      props.error ||
        props.confirmed?.partialDatabaseRows ||
        props.confirmed?.partialTasks
    );

  return (
    <Show
      when={
        needsAttention() ||
        reviewed().total ||
        needsYou().total ||
        viewCount() ||
        tabCount() ||
        omitted().count ||
        otherCount()
      }
    >
      <ReportScroller>
        <Show when={needsAttention()}>
          <Disclosure
            label={
              props.failureCount > 0
                ? t('agentReviews.attentionWhat', {
                    what: countLabel('item', props.failureCount),
                  })
                : t('agentReviews.needsAttention')
            }
            failure
          >
            <Show when={props.error}>{(error) => <p>{error()}</p>}</Show>
            <PartialWrites confirmed={props.confirmed} />
            <Show when={props.failures.length > 0}>
              <ul class="list-disc space-y-2 pl-4">
                <For each={props.failures}>
                  {(failure) => (
                    <li>
                      <span class="text-ink">
                        {failure.title || t('agentReviews.untitled')}
                      </span>
                      <Show when={failure.reason}> — {failure.reason}</Show>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
            <SampleHint
              shown={props.failures.length}
              total={props.failureCount}
              noun="item"
            />
          </Disclosure>
        </Show>
        <Show when={needsYou().total > 0}>
          <Disclosure
            expanded
            label={t('agentReviews.needsYouWhat', {
              what: omissionCountLabel(needsYou()),
            })}
          >
            <OmissionList items={byHandItems()} totals={needsYou()} />
          </Disclosure>
        </Show>
        <Show when={reviewed().total > 0}>
          <Disclosure
            label={t('agentReviews.notImportedWhat', {
              what: omissionCountLabel(reviewed()),
            })}
          >
            <For each={choices()}>
              {(choice) => (
                <Show when={choice.totals.total > 0}>
                  <p class="font-medium text-ink">
                    {choice.label} · {omissionCountLabel(choice.totals)}
                  </p>
                  <OmissionList items={choice.items} totals={choice.totals} />
                </Show>
              )}
            </For>
          </Disclosure>
        </Show>
        <Show when={omitted().count > 0}>
          <Disclosure
            label={t('agentReviews.notCopiedWhat', {
              what: countLabel('item', omitted().count),
            })}
          >
            <ul class="list-disc space-y-2 pl-4">
              <For each={omissions()}>{(note) => <li>{note.message}</li>}</For>
            </ul>
            <SampleHint
              shown={omissions().length}
              total={omitted().lines}
              noun="notice"
            />
          </Disclosure>
        </Show>
        <Show when={viewCount() > 0}>
          <Disclosure
            label={t('agentReviews.viewChangesWhat', {
              what: countLabel('view', viewCount()),
            })}
          >
            <ul class="list-disc space-y-2 pl-4">
              <For each={views()}>
                {({ database, view }) => (
                  <li>
                    <p>
                      <span class="font-medium text-ink">
                        {database} › {view.title}
                      </span>
                      <Show when={view.changes[0]}>
                        {(change) => <> · {change().message}</>}
                      </Show>
                    </p>
                    <Show when={view.changes.length > 1}>
                      <ul class="list-disc space-y-2 pl-4">
                        <For each={view.changes.slice(1)}>
                          {(change) => <li>{change.message}</li>}
                        </For>
                      </ul>
                    </Show>
                  </li>
                )}
              </For>
            </ul>
            <SampleHint
              shown={views().length}
              total={viewCount()}
              noun="view"
            />
            <SampleHint
              shown={shownViewChanges()}
              total={props.details.viewChangeCount ?? shownViewChanges()}
              noun="change"
            />
          </Disclosure>
        </Show>
        <Show when={tabCount() > 0}>
          <Disclosure
            label={t('agentReviews.tabChoicesWhat', {
              what: countLabel('placement', tabCount()),
            })}
          >
            <ul class="list-disc space-y-2 pl-4">
              <For each={props.details.tabChoices}>
                {(choice) => (
                  <li>
                    <span class="font-medium text-ink">
                      {choice.containerTitle
                        ? `${choice.containerTitle} › `
                        : ''}
                      {choice.database}
                    </span>
                    {' · '}
                    {t('agentReviews.tabUsed', { tab: choice.tab })}
                  </li>
                )}
              </For>
            </ul>
            <p>{t('agentReviews.firstTab')}</p>
            <SampleHint
              shown={props.details.tabChoices.length}
              total={tabCount()}
              noun="placement"
            />
          </Disclosure>
        </Show>
        <Show when={otherCount() > 0}>
          <Disclosure
            label={t('agentReviews.otherDetailsWhat', {
              what: countLabel('notice', otherCount()),
            })}
          >
            <ul class="list-disc space-y-2 pl-4">
              <For each={otherNotes()}>{(note) => <li>{note.message}</li>}</For>
            </ul>
            <SampleHint
              shown={otherNotes().length}
              total={otherCount()}
              noun="notice"
            />
          </Disclosure>
        </Show>
      </ReportScroller>
    </Show>
  );
}
