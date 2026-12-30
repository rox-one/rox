import { t } from '@app/lib/i18n';
import PlusIcon from '@icon/system/regular/plus.svg';
import { TruncatedText } from '@ui';
import { Dropdown } from '@ui/components/Dropdown';
import { cn } from '@ui/utils/classname';
import { For, Show } from 'solid-js';
import type { ColumnCalculation } from '../../database/core/column-summary';
import type { CalculationOption } from '../primitives/footer-calculations';

export type CalculationCellProps = {
  columnName: string;
  options: readonly CalculationOption[];
  shown: CalculationOption;
  /** The figure for `shown`, over the rows in view. */
  figure: string;
  onChoose: (calculation: ColumnCalculation) => void;
};

/**
 * One column's footer cell: its calculation, or "Add calculation". A cell
 * under 110px shows only the plus, and only on hover.
 */
export function CalculationCell(props: CalculationCellProps) {
  const none = () => props.shown.value === 'none';
  return (
    <div class="@container/dbv2-calc group/dbv2-calc flex min-w-0 flex-1 items-center px-1">
      <Dropdown>
        <Dropdown.Trigger
          size="xs"
          variant="ghost"
          class={cn(
            'min-w-0',
            none() &&
              '@max-[110px]/dbv2-calc:opacity-0 group-hover/dbv2-calc:opacity-100 focus-visible:opacity-100 data-expanded:opacity-100'
          )}
          aria-label={t('databaseView.calculationFor', {
            column: props.columnName,
            name: t(props.shown.label),
          })}
        >
          <Show
            when={!none()}
            fallback={
              <>
                <PlusIcon class="size-3.5 shrink-0 text-ink-muted" />
                <span class="truncate text-ink-muted @max-[110px]/dbv2-calc:hidden">
                  {t('databaseView.addCalculation')}
                </span>
              </>
            }
          >
            <TruncatedText class="tabular-nums text-ink" text={props.figure} />
            <span class="truncate lowercase text-ink-muted">
              {t(props.shown.suffix ?? props.shown.label)}
            </span>
          </Show>
        </Dropdown.Trigger>
        <Dropdown.Content>
          <Dropdown.Group>
            <Dropdown.GroupLabel>{props.columnName}</Dropdown.GroupLabel>
            <For each={props.options}>
              {(option) => (
                <Dropdown.Item onSelect={() => props.onChoose(option.value)}>
                  {t(option.label)}
                </Dropdown.Item>
              )}
            </For>
          </Dropdown.Group>
        </Dropdown.Content>
      </Dropdown>
    </div>
  );
}
