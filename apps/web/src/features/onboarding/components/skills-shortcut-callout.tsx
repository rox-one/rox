import { interfaceLanguage } from '@app/lib/i18n';
import { cn } from '@ui/utils/classname';
import { For } from 'solid-js';

export type SkillsCalloutLocale = 'en' | 'ru';

type ShortcutRow = {
  key: string;
  title: string;
  description: string;
  examples?: readonly string[];
};

const SKILL_EXAMPLES = [
  '$research-and-synthesis',
  '$catch-me-up',
  '$systematic-debugging',
] as const;

function resolveLocale(override?: SkillsCalloutLocale): SkillsCalloutLocale {
  if (override) return override;
  return interfaceLanguage() === 'en' ? 'en' : 'ru';
}

export function skillsShortcutToastCopy(locale?: SkillsCalloutLocale): {
  title: string;
  description: string;
} {
  if (resolveLocale(locale) === 'en') {
    return {
      title: 'Invoke skills with $',
      description:
        'Type $ in any chat or channel (e.g. $catch-me-up) — replacing /.',
    };
  }
  return {
    title: 'Вызывайте навыки через $',
    description:
      'Введите $ в любом чате или канале (например, $catch-me-up) — вместо прежнего /.',
  };
}

function getCalloutCopy(locale: SkillsCalloutLocale): {
  heading: string;
  ariaLabel: string;
  rows: readonly ShortcutRow[];
} {
  if (locale === 'en') {
    return {
      heading: 'Quick shortcuts',
      ariaLabel: 'Quick keyboard shortcuts',
      rows: [
        {
          key: '$',
          title: 'Invoke skills in any chat or channel',
          description:
            'Run skills from the marketplace with $ (replaces the old / trigger).',
          examples: SKILL_EXAMPLES,
        },
        {
          key: '@',
          title: 'Mention anything in context',
          description: 'Tag teammates, agents, documents, and tasks inline.',
        },
        {
          key: 'R',
          title: 'Jump between surfaces',
          description: 'Switch views quickly without leaving the keyboard.',
        },
      ],
    };
  }
  return {
    heading: 'Быстрые команды',
    ariaLabel: 'Быстрые команды клавиатуры',
    rows: [
      {
        key: '$',
        title: 'Вызов навыков в любом чате или канале',
        description:
          'Запускайте навыки из каталога через $ (вместо прежнего /).',
        examples: SKILL_EXAMPLES,
      },
      {
        key: '@',
        title: 'Упоминания в контексте',
        description: 'Отмечайте коллег, агентов, документы и задачи в тексте.',
      },
      {
        key: 'R',
        title: 'Быстрый переход между разделами',
        description: 'Переключайтесь между экранами прямо с клавиатуры.',
      },
    ],
  };
}

/**
 * Onboarding guide introducing `$` skill invocation (replacing `/`), `@`
 * context mentions, and `R` quick navigation across desktop and mobile flows.
 */
export function SkillsShortcutCallout(props: {
  locale?: SkillsCalloutLocale;
  compact?: boolean;
  class?: string;
}) {
  const locale = () => resolveLocale(props.locale);
  const copy = () => getCalloutCopy(locale());

  return (
    <aside
      data-skills-shortcut-callout
      aria-label={copy().ariaLabel}
      class={cn(
        'w-full rounded-2xl border border-edge bg-surface-1/90 text-left font-[Inter_Variable] shadow-[0_1px_2px_rgba(35,43,53,0.04)]',
        props.compact ? 'p-3.5' : 'p-4 sm:p-5',
        props.class
      )}
    >
      <p class="text-[11px] font-medium tracking-wide text-ink-extra-muted uppercase">
        {copy().heading}
      </p>
      <ul
        class={cn(
          'flex flex-col',
          props.compact ? 'mt-2.5 gap-2.5' : 'mt-3 gap-3'
        )}
      >
        <For each={copy().rows}>
          {(row) => (
            <li class="flex items-start gap-3">
              <kbd class="mt-0.5 inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md border border-edge bg-surface-4 px-1.5 font-mono text-xs font-medium leading-none text-ink shadow-[0_1px_0_0_var(--color-edge)]">
                {row.key}
              </kbd>
              <div class="min-w-0 flex-1">
                <p
                  class={cn(
                    'font-medium leading-5 text-ink',
                    props.compact ? 'text-[13px]' : 'text-sm'
                  )}
                >
                  {row.title}
                </p>
                <p
                  class={cn(
                    'mt-0.5 font-normal text-ink-muted',
                    props.compact
                      ? 'text-xs leading-[1.45]'
                      : 'text-xs leading-5'
                  )}
                >
                  {row.description}
                </p>
                {row.examples && (
                  <div class="mt-2 flex flex-wrap gap-1.5">
                    <For each={row.examples}>
                      {(example) => (
                        <code
                          translate="no"
                          class="rounded-md border border-edge-muted bg-surface px-1.5 py-0.5 font-mono text-[11px] font-normal text-ink-muted"
                        >
                          {example}
                        </code>
                      )}
                    </For>
                  </div>
                )}
              </div>
            </li>
          )}
        </For>
      </ul>
    </aside>
  );
}
