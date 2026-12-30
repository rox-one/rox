import { interfaceLanguage, t } from '@app/lib/i18n';
import MagnifyingGlassIcon from '@icon/system/regular/magnifying-glass.svg';
import PlusIcon from '@icon/system/regular/plus.svg';
import type { RegisteredSkillSummary } from '@service-storage/skills';
import {
  Badge,
  Button,
  cn,
  EmptyStatePanel,
  InputGroup,
  Skeleton,
  Tabs,
  ToggleSwitch,
} from '@ui';
import { For, Match, Show, Switch } from 'solid-js';
import { skillDisplayText } from '../core/builtin-skills';
import {
  SKILL_HARNESS_FILTERS,
  type SkillHarnessCounts,
  type SkillHarnessFilter,
  SKILLS_FILTER_TABS,
  type SkillsFilterTab,
  type SkillsTabCounts,
  skillHarnessOf,
} from '../core/skills-catalog';
import { ScopeIcon, ScopeLabel } from './skill-scope';

const TAB_LABEL_KEYS = {
  all: 'skills.tabAll',
  enabled: 'skills.tabEnabled',
  starter: 'skills.tabStarter',
  personal: 'skills.tabPersonal',
  team: 'skills.tabTeam',
} as const satisfies Record<SkillsFilterTab, string>;

const HARNESS_LABEL_KEYS = {
  all: 'skills.harnessAll',
  omp: 'skills.harnessOmp',
  agy: 'skills.harnessAgy',
  codex: 'skills.harnessCodex',
} as const satisfies Record<SkillHarnessFilter, string>;

export const skillsTabLabel = (tab: SkillsFilterTab): string =>
  t(TAB_LABEL_KEYS[tab]);

export function SkillCatalogPane(props: {
  items: RegisteredSkillSummary[];
  counts: SkillsTabCounts;
  tab: SkillsFilterTab;
  query: string;
  harness?: SkillHarnessFilter;
  harnessCounts?: SkillHarnessCounts;
  selectedSkillId: string | undefined;
  loading: boolean;
  error: boolean;
  togglingId: string | undefined;
  onTabChange: (tab: SkillsFilterTab) => void;
  onQueryChange: (query: string) => void;
  onHarnessChange?: (harness: SkillHarnessFilter) => void;
  onSelectSkill: (skillId: string) => void;
  onToggleSkill: (skillId: string, enabled: boolean) => void;
  onOpenNewSkill: () => void;
  onRetry: () => void;
  /** The touch shell's header names the view and holds New. */
  headerInShell?: boolean;
}) {
  const showAll = () => {
    props.onQueryChange('');
    props.onTabChange('all');
    props.onHarnessChange?.('all');
  };

  return (
    <div class="flex h-full min-h-0 flex-col bg-surface">
      <Show when={!props.headerInShell}>
        <header class="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-edge-muted px-4">
          <h1 class="text-base font-semibold text-ink">{t('skills.title')}</h1>
          <Button
            size="md"
            variant="primary"
            class="touch:h-11"
            onClick={() => props.onOpenNewSkill()}
            data-testid="skills-new-button"
          >
            <PlusIcon class="size-4" />
            {t('skills.actionNewSkill')}
          </Button>
        </header>
      </Show>

      <div class="flex shrink-0 flex-col gap-2 px-4 pt-3 pb-2 touch:pt-5">
        <p class="text-xs text-ink-muted">{t('skills.subtitle')}</p>
        <InputGroup size="md" class="rounded-full">
          <InputGroup.Addon>
            <MagnifyingGlassIcon />
          </InputGroup.Addon>
          <InputGroup.Input
            type="search"
            value={props.query}
            placeholder={t('skills.searchPlaceholder')}
            aria-label={t('skills.searchPlaceholder')}
            onInput={(event) => props.onQueryChange(event.currentTarget.value)}
            data-testid="skills-search-input"
          />
        </InputGroup>
        {/* One row at every width: it scrolls sideways rather than wrapping,
            and its smaller text keeps a 32px target. */}
        <div class="-mx-4 overflow-x-auto px-4 scrollbar-hidden">
          <Tabs
            aria-label={t('skills.tabsLabel')}
            size="xs"
            class="w-max [&>div]:min-h-8"
            value={props.tab}
            onChange={(value) => props.onTabChange(value)}
            options={SKILLS_FILTER_TABS.map((value) => ({
              value,
              label: skillsTabLabel(value),
              count: props.counts[value],
            }))}
          />
        </div>
        <Show when={props.onHarnessChange}>
          {(onChange) => (
            <div
              role="group"
              aria-label={t('skills.harnessFilterLabel')}
              class="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 scrollbar-hidden"
            >
              <For each={SKILL_HARNESS_FILTERS}>
                {(value) => {
                  const active = () => (props.harness ?? 'all') === value;
                  const count = () => props.harnessCounts?.[value];
                  return (
                    <Button
                      type="button"
                      size="xs"
                      variant={active() ? 'secondary' : 'ghost'}
                      aria-pressed={active()}
                      class="shrink-0 rounded-full"
                      data-testid={`skills-harness-pill-${value}`}
                      onClick={() => onChange()(value)}
                    >
                      <span>{t(HARNESS_LABEL_KEYS[value])}</span>
                      <Show when={count() !== undefined}>
                        <span class="text-[10px] text-ink-muted tabular-nums">
                          {count()}
                        </span>
                      </Show>
                    </Button>
                  );
                }}
              </For>
            </div>
          )}
        </Show>
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto px-2 pb-3 touch:pb-[calc(max(var(--safe-bottom,0px),var(--mobile-content-inset-bottom,0px))+16px)]">
        <Switch
          fallback={
            <>
              <p class="px-2 pb-1 text-xs text-ink-muted" role="status">
                {t('skills.shownCount', {
                  shown: props.items.length,
                  total: props.counts.all,
                })}
                <span class="sr-only"> {t('skills.numberHint')}</span>
              </p>
              <ol
                class="flex flex-col gap-0.5"
                data-testid="skills-catalog-list"
              >
                <For each={props.items}>
                  {(skill, index) => (
                    <SkillRow
                      skill={skill}
                      position={index() + 1}
                      selected={props.selectedSkillId === skill.id}
                      toggling={props.togglingId === skill.id}
                      onSelect={() => props.onSelectSkill(skill.id)}
                      onToggle={(enabled) =>
                        props.onToggleSkill(skill.id, enabled)
                      }
                    />
                  )}
                </For>
              </ol>
            </>
          }
        >
          <Match when={props.loading}>
            <Skeleton.List label={t('skills.loading')} count={6} />
          </Match>
          <Match when={props.error}>
            <div role="alert" class="flex flex-col items-start gap-2 p-4">
              <p class="text-sm text-ink">{t('skills.loadError')}</p>
              <Button size="md" variant="secondary" onClick={props.onRetry}>
                {t('skills.retry')}
              </Button>
            </div>
          </Match>
          <Match when={props.items.length === 0}>
            <EmptyStatePanel
              centered
              title={
                props.query.trim()
                  ? t('skills.emptySearchTitle')
                  : t('skills.emptyTabTitle', {
                      tab: skillsTabLabel(props.tab),
                    })
              }
              description={t('skills.emptyDescription')}
              primaryAction={{
                label: t('skills.clearFilters'),
                onClick: showAll,
              }}
            />
          </Match>
        </Switch>
      </div>
    </div>
  );
}

function SkillRow(props: {
  skill: RegisteredSkillSummary;
  position: number;
  selected: boolean;
  toggling: boolean;
  onSelect: () => void;
  onToggle: (enabled: boolean) => void;
}) {
  const text = () => skillDisplayText(props.skill, interfaceLanguage());
  const harness = () => skillHarnessOf(props.skill);
  return (
    <li
      class={cn(
        // Hover is a neutral fill; the open skill has the accent bar and tint.
        'relative flex items-start gap-3 rounded-xl py-2.5 pr-3 pl-3 transition-colors duration-120 motion-reduce:transition-none',
        props.selected
          ? 'bg-list-selected before:absolute before:inset-y-2 before:left-0 before:w-0.75 before:rounded-full before:bg-accent'
          : 'hover:bg-hover'
      )}
      data-testid={`skill-card-${props.skill.slug}`}
    >
      <span
        class="mt-1.5 w-5 shrink-0 text-right text-xs text-ink-muted tabular-nums"
        aria-hidden="true"
      >
        {props.position}
      </span>
      <ScopeIcon scopeKind={props.skill.scopeKind} />
      <button
        type="button"
        aria-current={props.selected ? 'true' : undefined}
        class="static min-w-0 flex-1 text-left outline-none after:absolute after:inset-0 after:rounded-xl keyboard:focus-visible:after:inset-ring-2 keyboard:focus-visible:after:inset-ring-edge-focus"
        onClick={() => props.onSelect()}
      >
        <span class="block text-xs font-semibold text-ink wrap-anywhere">
          {text().title}
        </span>
        <span class="mt-0.5 line-clamp-2 text-[11px] leading-4 text-ink-muted">
          {text().description}
        </span>
        <span class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] leading-4 text-ink-muted">
          <code class="rounded bg-inset px-1.5 py-0.5 font-mono text-[10px] leading-3 text-ink-muted">
            {`$${props.skill.slug}`}
          </code>
          <Show when={harness()}>
            {(value) => (
              <Badge size="xs" variant="secondary">
                {t(HARNESS_LABEL_KEYS[value()])}
              </Badge>
            )}
          </Show>
          <ScopeLabel scopeKind={props.skill.scopeKind} />
          <Show when={props.skill.activeBindingsCount > 0}>
            <span>
              {t('skills.bindingsCount', {
                count: props.skill.activeBindingsCount,
              })}
            </span>
          </Show>
        </span>
      </button>

      {/* Above the row's own target, so a press here never opens the skill. */}
      <div class="relative z-1 flex shrink-0 flex-col items-end gap-1 pt-0.5">
        <ToggleSwitch
          size="sm"
          checked={props.skill.enabled}
          disabled={props.toggling}
          label={t('skills.toggleAriaLabel', { title: text().title })}
          labelClass="sr-only"
          onChange={(enabled: boolean) => props.onToggle(enabled)}
        />
        <span aria-hidden="true" class="text-[11px] leading-4 text-ink-muted">
          {props.skill.enabled
            ? t('skills.statusEnabled')
            : t('skills.statusDisabled')}
        </span>
      </div>
    </li>
  );
}
