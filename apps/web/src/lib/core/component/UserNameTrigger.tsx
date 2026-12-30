import { isTouchDevice } from '@core/mobile/isTouchDevice';
import { cn } from '@ui/utils/classname';
import type { JSX } from 'solid-js';
import { UserCardTrigger } from './UserCardTrigger';
import type { UserCardTarget } from './userCardActions';

/**
 * A person's or agent's name that lights up under the pointer and opens their
 * card, the one their avatar opens.
 */
export function UserNameTrigger(props: {
  /** Read when the card opens. */
  user: UserCardTarget;
  children: JSX.Element;
  class?: string;
}) {
  return (
    <UserCardTrigger
      placement="top-start"
      openOnPress
      triggerClass={cn(
        // The margin takes the padding back, so the highlight has room around
        // the name without moving it.
        '-mx-0.5 rounded-md px-0.5 hover:bg-accent/20 hover:text-accent data-expanded:bg-accent/20 data-expanded:text-accent',
        props.class
      )}
      // Like the avatar: a list of messages is not a list of tab stops.
      triggerTabIndex={isTouchDevice() ? 0 : -1}
      user={props.user}
      trigger={props.children}
    />
  );
}
