/**
 * The other editors on a question or section, as the app shows people
 * elsewhere: their avatars, ringed in the color their cursor has.
 */
import { formatLocale, t } from '@app/lib/i18n';
import { UserIcon } from '@core/component/UserIcon';
import { getDisplayName, tryRoxId } from '@core/user';
import { AvatarGroup } from '@ui';
import { For } from 'solid-js';
import type { EditorsProps } from './context/form-context';

const nameOf = (userId: string | undefined) =>
  getDisplayName(tryRoxId(userId ?? ''), { emailFallback: 'local-part' }) ||
  t('formEditor.someone');

export function FormEditors(props: EditorsProps) {
  const names = () =>
    new Intl.ListFormat(formatLocale(), { type: 'conjunction' }).format(
      props.peers.map((peer) => nameOf(peer.userId))
    );
  return (
    <AvatarGroup
      size="sm"
      role="group"
      aria-label={t(
        props.selected === 'question'
          ? 'formEditor.editorOnQuestion'
          : 'formEditor.editorOnSection',
        { names: names(), count: props.peers.length }
      )}
    >
      <For each={props.peers}>
        {(peer) => (
          <span
            class="flex"
            style={{
              '--avatar-group-separator': `var(--color-${peer.color}, var(--color-accent))`,
            }}
          >
            <UserIcon
              id={peer.userId ?? ''}
              size="sm"
              showTooltip
              suppressClick
            />
          </span>
        )}
      </For>
    </AvatarGroup>
  );
}

/** A person as the app shows people: their avatar and name. */
export function FormPerson(props: { userId: string }) {
  return (
    <span class="flex min-w-0 items-center gap-1.5">
      <UserIcon id={props.userId} size="sm" suppressClick />
      <span class="truncate">{nameOf(props.userId)}</span>
    </span>
  );
}
