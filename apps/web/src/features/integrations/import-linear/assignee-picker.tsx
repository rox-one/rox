import { t } from '@app/lib/i18n';
import { UserIcon } from '@core/component/UserIcon';
import { getShownEmailFor } from '@core/user/displayName';
import type { IUser } from '@core/user/types';
import { Popover } from '@kobalte/core/popover';
import { PropertyEntitySelector } from '@property/editors/selectors/PropertyEntitySelector';
import { Button, TruncatedText } from '@ui';
import { createSignal, Show } from 'solid-js';

/** Single-assignee property picker; only its open window and current choice live here. */
export function ImportAssigneePicker(props: {
  label: string;
  person: IUser | null;
  disabled: boolean;
  onChange: (person: IUser | null) => void;
}) {
  const [open, setOpen] = createSignal(false);
  let picked: IUser | undefined;
  const label = () => {
    const person = props.person;
    if (!person) return t('statusAndImport.unassigned');
    const email = getShownEmailFor(person.id, person.email);
    const name = person.name || email || '';
    return email && email !== name ? `${name} (${email})` : name;
  };
  return (
    <Popover
      open={open() && !props.disabled}
      onOpenChange={setOpen}
      placement="bottom-end"
    >
      <Popover.Trigger
        as={Button}
        variant="secondary"
        size="sm"
        disabled={props.disabled}
        aria-label={t('statusAndImport.mapNamed', { name: props.label })}
        class="max-w-full min-w-40 justify-start sm:max-w-80"
      >
        <Show when={props.person}>
          {(person) => (
            <UserIcon
              id={person().id}
              name={label()}
              size="sm"
              showTooltip={false}
              suppressClick
            />
          )}
        </Show>
        <TruncatedText text={label()} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content class="menu-surface z-action-menu w-80 max-w-[calc(100vw-1rem)] menu-open-animation">
          <Popover.Title class="sr-only">
            {t('statusAndImport.mapAssignee')}
          </Popover.Title>
          <Button
            variant="ghost"
            onClick={() => {
              props.onChange(null);
              setOpen(false);
            }}
          >
            {t('statusAndImport.unassigned')}
          </Button>
          <PropertyEntitySelector
            config={{
              specificEntityType: 'USER',
              isMultiSelect: false,
              placeholder: t('statusAndImport.searchAssignees'),
              additionalUsers: () => (props.person ? [props.person] : []),
            }}
            selectedOptions={() =>
              new Set(props.person ? [props.person.id] : [''])
            }
            onUserSelected={(user) => {
              picked = { id: user.id, email: user.email, name: user.name };
            }}
            setSelectedOptions={(ids) => {
              const id = [...ids][0];
              const current = picked;
              picked = undefined;
              if (!id) props.onChange(null);
              else if (current?.id === id) props.onChange(current);
              else if (props.person?.id === id) props.onChange(props.person);
            }}
            onClose={() => setOpen(false)}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover>
  );
}
