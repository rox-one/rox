import { type TranslationKey, t } from '@app/lib/i18n';
/**
 * App adapters for the respond page's pickers: people and documents through
 * the mention menu the grid's entity cells use, related rows through the
 * grid's relation source. Values stay `CellValue`s of the column's kind.
 */
import {
  DatabaseMentionPicker,
  DatabaseMentionValue,
} from '@block-database/database-mentions';
import { createDatabaseRelations } from '@block-database/queries/database-relations';
import MagnifyingGlass from '@icon/system/regular/magnifying-glass.svg';
import Plus from '@icon/system/regular/plus.svg';
import X from '@icon/system/regular/x.svg';
import { useDatabaseTableChanges } from '@queries/storage/databases-sync';
import { Checkbox, cn, Input } from '@ui';
import { Skeleton } from '@ui/components/Skeleton';
import { createSignal, For, Show } from 'solid-js';
import type {
  EntityPickerProps,
  RelationPickerProps,
} from './context/form-context';
import type { FormEntityKind, FormEntityReference } from './core/form-model';

function entitiesOf(props: { value: EntityPickerProps['value'] }) {
  return props.value?.type === 'entities' ? props.value.value : [];
}

/** What a picker's button says: choosing the first of `target`, or another. */
const PICK_LABELS: Record<
  FormEntityKind,
  { first: TranslationKey; another: TranslationKey }
> = {
  USER: {
    first: 'formEditor.choosePerson',
    another: 'formEditor.addAnotherPerson',
  },
  DOCUMENT: {
    first: 'formEditor.chooseDocument',
    another: 'formEditor.addAnotherDocument',
  },
  TASK: {
    first: 'formEditor.chooseTask',
    another: 'formEditor.addAnotherTask',
  },
  COMPANY: {
    first: 'formEditor.chooseCompany',
    another: 'formEditor.addAnotherCompany',
  },
  CONTACT: {
    first: 'formEditor.chooseContact',
    another: 'formEditor.addAnotherContact',
  },
  CALL_RECORD: {
    first: 'formEditor.chooseCall',
    another: 'formEditor.addAnotherCall',
  },
  CHANNEL: {
    first: 'formEditor.chooseChannel',
    another: 'formEditor.addAnotherChannel',
  },
  CHAT: {
    first: 'formEditor.chooseChat',
    another: 'formEditor.addAnotherChat',
  },
  PROJECT: {
    first: 'formEditor.chooseFolder',
    another: 'formEditor.addAnotherFolder',
  },
  THREAD: {
    first: 'formEditor.chooseEmail',
    another: 'formEditor.addAnotherEmail',
  },
  CALENDAR_EVENT: {
    first: 'formEditor.chooseEvent',
    another: 'formEditor.addAnotherEvent',
  },
  INITIATIVE: {
    first: 'formEditor.chooseProject',
    another: 'formEditor.addAnotherProject',
  },
};

export function FormEntityPicker(props: EntityPickerProps) {
  const [open, setOpen] = createSignal(false);
  const [search, setSearch] = createSignal('');
  let anchor: HTMLButtonElement | undefined;
  const chosen = () => entitiesOf(props);
  const set = (next: FormEntityReference[]) =>
    props.onChange(
      next.length ? { type: 'entities', value: next } : { type: 'clear' }
    );

  return (
    <div class="flex flex-col gap-2">
      <Show when={chosen().length > 0}>
        <ul
          class="flex flex-wrap gap-1.5"
          aria-label={t('formEditor.chosen', { question: props.label })}
        >
          <For each={chosen()}>
            {(entity) => (
              <li class="flex items-center gap-1 rounded-full border border-edge-muted bg-panel py-0.5 pr-1 pl-2 text-sm">
                <DatabaseMentionValue
                  id={entity.entityId}
                  entityType={entity.entityType}
                />
                <button
                  type="button"
                  aria-label={t('formEditor.remove')}
                  class="flex size-5 items-center justify-center rounded-full text-ink-muted outline-none hover:bg-hover hover:text-ink focus-visible:ring-2 focus-visible:ring-edge-focus"
                  onClick={() =>
                    set(
                      chosen().filter(
                        (item) => item.entityId !== entity.entityId
                      )
                    )
                  }
                >
                  <X class="size-3" />
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={props.multi || chosen().length === 0}>
        <button
          ref={anchor}
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open()}
          aria-invalid={props.invalid}
          class={cn(
            'flex h-10 w-full max-w-sm items-center gap-2 rounded-md border bg-input px-3 text-left text-sm text-ink-placeholder outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-edge-focus',
            props.invalid ? 'border-failure' : 'border-edge-muted'
          )}
          onClick={() => {
            setSearch('');
            setOpen(true);
          }}
        >
          <Show
            when={chosen().length > 0}
            fallback={<MagnifyingGlass class="size-4" aria-hidden="true" />}
          >
            <Plus class="size-4" aria-hidden="true" />
          </Show>
          {t(
            PICK_LABELS[props.target][chosen().length > 0 ? 'another' : 'first']
          )}
        </button>
      </Show>
      <Show when={open()}>
        <DatabaseMentionPicker
          anchor={anchor}
          specificEntityType={props.target}
          value={null}
          search={search()}
          onSearchChange={setSearch}
          onSelect={(mention) => {
            const reference: FormEntityReference = {
              entityType: props.target,
              entityId: mention.id,
            };
            set(
              props.multi
                ? [
                    ...chosen().filter((item) => item.entityId !== mention.id),
                    reference,
                  ]
                : [reference]
            );
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      </Show>
    </div>
  );
}

/** Rows of the related table, by their title column, searched in place. */
export function FormRelationPicker(props: RelationPickerProps) {
  const [search, setSearch] = createSignal('');
  const relations = createDatabaseRelations({
    targets: () => [{ databaseId: props.databaseId, tableId: props.tableId }],
    onTableChanged: (listener) =>
      useDatabaseTableChanges((change) => listener(change.tableId)),
  });
  const source = () => relations(props.tableId);
  const searchLabel = () => {
    const table = source().name();
    return table
      ? t('formEditor.searchIn', { table })
      : t('formEditor.searchRows');
  };
  const accessNote = () => {
    const table = source().name();
    return table
      ? t('formEditor.youNeedAccess', { table })
      : t('formEditor.youNeedAccessRelated');
  };
  const chosen = () => (props.value?.type === 'rows' ? props.value.value : []);
  const shown = () => {
    const term = search().trim().toLowerCase();
    const rows = source().rows();
    return term
      ? rows.filter((row) => row.name.toLowerCase().includes(term))
      : rows;
  };
  const toggle = (rowId: string, checked: boolean) => {
    const next = checked
      ? [...chosen(), rowId]
      : chosen().filter((id) => id !== rowId);
    props.onChange(
      next.length ? { type: 'rows', value: next } : { type: 'clear' }
    );
  };
  return (
    <div
      class={cn(
        'flex flex-col gap-2 rounded-lg border p-2',
        props.invalid ? 'border-failure' : 'border-edge-muted'
      )}
    >
      <Input
        type="search"
        aria-label={searchLabel()}
        placeholder={searchLabel()}
        value={search()}
        onInput={(event) => setSearch(event.currentTarget.value)}
      />
      <Show
        when={!source().error()}
        fallback={<p class="px-1 text-xs text-ink-muted">{accessNote()}</p>}
      >
        <Show
          when={!source().loading() || source().rows().length > 0}
          fallback={
            <Skeleton.List label={t('formEditor.loadingRows')} count={3} />
          }
        >
          <ul
            class="flex max-h-56 flex-col overflow-y-auto"
            aria-label={props.label}
          >
            <For
              each={shown()}
              fallback={
                <li class="px-1 py-1 text-xs text-ink-muted">
                  {t('formEditor.noRowsMatch')}
                </li>
              }
            >
              {(row) => (
                <li>
                  <Checkbox
                    checked={chosen().includes(row.id)}
                    onChange={(checked) => toggle(row.id, checked)}
                    class="flex min-h-8 gap-2.5 rounded-md px-1.5 text-sm text-ink hover:bg-hover"
                  >
                    <Checkbox.Control />
                    <Checkbox.Label class="flex min-h-8 min-w-0 flex-1 items-center">
                      <span class="truncate">
                        {row.name || t('common.untitled')}
                      </span>
                    </Checkbox.Label>
                  </Checkbox>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </Show>
    </div>
  );
}
