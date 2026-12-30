import { UserNameTrigger } from '@core/component/UserNameTrigger';
import { isBotPrincipalId } from '@core/constant/macroAgent';
import { tryRoxId } from '@core/user';
import { Show } from 'solid-js';

export type NamedPerson = { id: string; name: string };

/** Someone named inside a timeline line. The name opens their card, unless
 * the id belongs to nobody with a profile. */
export function PersonName(props: { person: NamedPerson }) {
  const hasProfile = () =>
    isBotPrincipalId(props.person.id) || !!tryRoxId(props.person.id);
  return (
    <Show when={hasProfile()} fallback={props.person.name}>
      <UserNameTrigger
        user={{ id: props.person.id, displayName: props.person.name }}
      >
        {props.person.name}
      </UserNameTrigger>
    </Show>
  );
}
