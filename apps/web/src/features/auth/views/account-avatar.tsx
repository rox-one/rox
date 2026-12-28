import { ENABLE_PROFILE_PICTURES } from '@core/constant/featureFlags';
import { staticFileSizedUrl } from '@core/constant/servers';
import { useProfilePictureUrl } from '@core/signal/profilePicture';
import { getInitialsFromName } from '@core/user';
import { Avatar } from '@ui';
import { Show } from 'solid-js';
import type { AuthUser } from '../context/auth-context';

function ProfilePicture(props: { id: string }) {
  const [url] = useProfilePictureUrl(props.id);
  return (
    <Show when={url()}>
      {(picture) => (
        <Avatar.Image src={staticFileSizedUrl(picture(), 'small')} alt="" />
      )}
    </Show>
  );
}

/** The account's picture over its initials, which stay when it has none. */
export function AccountAvatar(props: { user: AuthUser }) {
  return (
    <Avatar size="lg">
      <Avatar.Fallback>
        {getInitialsFromName(
          props.user.name,
          props.user.handle ?? props.user.email ?? ''
        )}
      </Avatar.Fallback>
      <Show when={ENABLE_PROFILE_PICTURES && props.user.id} keyed>
        {(id) => <ProfilePicture id={id} />}
      </Show>
    </Avatar>
  );
}
