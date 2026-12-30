import { percentagePointsText } from '@app/features/database/core/column-inference';
import { formatLocale, type TranslationKey, t } from '@app/lib/i18n';
import { match } from 'ts-pattern';
import type { FormColumn, GateNode, GateRules, GateTest } from './form-model';

/** A date as rules read it: "Sep 1, 2026", in UTC like the stored value. */
export function ruleDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(formatLocale(), {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function joinOptions(labels: string[], type: 'disjunction' | 'conjunction') {
  return new Intl.ListFormat(formatLocale(), { type }).format(labels);
}

/** One rule as a whole sentence, so each language orders its own words. */
function testSentence(test: GateTest, column: FormColumn | undefined): string {
  const question = column?.name ?? t('formEditor.removedQuestion');
  const optionLabel = (id: string) =>
    column?.options.find((option) => option.id === id)?.label ??
    t('formEditor.removedOptionInline');
  return match(test)
    .with({ kind: 'presence', operator: 'isEmpty' }, () =>
      t('formEditor.ruleEmpty', { question })
    )
    .with({ kind: 'presence', operator: 'isNotEmpty' }, () =>
      t('formEditor.ruleAnswered', { question })
    )
    .with({ kind: 'text' }, ({ operator, value }) => {
      const key = match(operator)
        .returnType<TranslationKey>()
        .with('is', () => 'formEditor.ruleTextIs')
        .with('isNot', () => 'formEditor.ruleTextIsNot')
        .with('contains', () => 'formEditor.ruleContains')
        .with('doesNotContain', () => 'formEditor.ruleNotContains')
        .with('startsWith', () => 'formEditor.ruleStartsWith')
        .with('endsWith', () => 'formEditor.ruleEndsWith')
        .exhaustive();
      return t(key, { question, value });
    })
    .with({ kind: 'number' }, ({ operator, value }) => {
      const key = match(operator)
        .returnType<TranslationKey>()
        .with('is', () => 'formEditor.ruleNumberIs')
        .with('isNot', () => 'formEditor.ruleNumberIsNot')
        .with('greaterThan', () => 'formEditor.ruleMoreThan')
        .with('greaterThanOrEqual', () => 'formEditor.ruleAtLeast')
        .with('lessThan', () => 'formEditor.ruleLessThan')
        .with('lessThanOrEqual', () => 'formEditor.ruleAtMost')
        .exhaustive();
      return t(key, {
        question,
        value: column?.percentage
          ? `${percentagePointsText(value)}%`
          : String(value),
      });
    })
    .with({ kind: 'date' }, ({ operator, value }) => {
      const key = match(operator)
        .returnType<TranslationKey>()
        .with('before', () => 'formEditor.ruleBefore')
        .with('after', () => 'formEditor.ruleAfter')
        .with('onOrBefore', () => 'formEditor.ruleOnOrBefore')
        .with('onOrAfter', () => 'formEditor.ruleOnOrAfter')
        .exhaustive();
      return t(key, { question, value: ruleDate(value) });
    })
    .with({ kind: 'dateRange' }, ({ operator, value }) => {
      const key = match(operator)
        .returnType<TranslationKey>()
        .with('contains', () => 'formEditor.ruleIncludesDate')
        .with('doesNotContain', () => 'formEditor.ruleNotIncludesDate')
        .with('endsBefore', () => 'formEditor.ruleEndsBefore')
        .with('endsOnOrAfter', () => 'formEditor.ruleEndsOnOrAfter')
        .with('startsAfter', () => 'formEditor.ruleStartsAfter')
        .with('startsOnOrBefore', () => 'formEditor.ruleStartsOnOrBefore')
        .exhaustive();
      return t(key, { question, value: ruleDate(value) });
    })
    .with({ kind: 'checkbox' }, ({ checked }) =>
      checked
        ? t('formEditor.ruleChecked', { question })
        : t('formEditor.ruleUnchecked', { question })
    )
    .with({ kind: 'options' }, ({ operator, options }) => {
      const labels = options.map(optionLabel);
      const any = joinOptions(labels, 'disjunction');
      return match(operator)
        .with('isAnyOf', () =>
          t('formEditor.ruleAnyOf', { question, options: any })
        )
        .with('isNoneOf', () =>
          t('formEditor.ruleNoneOf', { question, options: any })
        )
        .with('hasAny', () =>
          t('formEditor.ruleHasAny', { question, options: any })
        )
        .with('hasAll', () =>
          t('formEditor.ruleHasAll', {
            question,
            options: joinOptions(labels, 'conjunction'),
          })
        )
        .with('hasNone', () =>
          t('formEditor.ruleHasNone', { question, options: any })
        )
        .exhaustive();
    })
    .with({ kind: 'entities' }, ({ operator, entities }) => {
      const count = entities.length;
      return match(operator)
        .with('isAnyOf', 'hasAny', () =>
          t('formEditor.ruleEntityAnyOf', { question, count })
        )
        .with('isNoneOf', 'hasNone', () =>
          t('formEditor.ruleEntityNoneOf', { question, count })
        )
        .with('hasAll', () =>
          t('formEditor.ruleEntityHasAll', { question, count })
        )
        .exhaustive();
    })
    .exhaustive();
}

function nodeSentence(
  node: GateNode,
  columns: ReadonlyMap<string, FormColumn>
): string {
  if (node.kind === 'group') return `(${groupSentence(node, columns)})`;
  return testSentence(node.test, columns.get(node.column));
}

function groupSentence(
  rules: GateRules,
  columns: ReadonlyMap<string, FormColumn>
): string {
  // A stored nested group may hold no conditions.
  if (rules.conditions.length === 0) return '';
  return rules.conditions
    .map((node) => nodeSentence(node, columns))
    .reduce((left, right) =>
      rules.conjunction === 'and'
        ? t('formEditor.ruleAnd', { left, right })
        : t('formEditor.ruleOr', { left, right })
    );
}

/** A gate's rules as one line: "IF Team is not Contractor AND Start date is before Sep 1, 2026". */
export function rulesSentence(
  rules: GateRules | null,
  columns: ReadonlyMap<string, FormColumn>
): string | undefined {
  if (!rules || rules.conditions.length === 0) return undefined;
  return t('formEditor.ruleIf', { rules: groupSentence(rules, columns) });
}
