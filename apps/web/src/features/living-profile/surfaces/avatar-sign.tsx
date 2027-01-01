import { useUserId } from '@core/context/user';
import { type JSX, Show } from 'solid-js';
import { SignDrawing } from '../components/sign-drawing';
import { smallSignLines } from '../core/drawing';
import { useProfileStateQuery } from '../queries/living-profile';

/**
 * The person's own photo inside their sign, which grows with what the app
 * knows. Without a profile, or while it is unknown, just the photo.
 */
export function AvatarSign(props: { children: JSX.Element }) {
  const userId = useUserId();
  const query = useProfileStateQuery(() => !!userId());
  const profile = () => {
    const known = query.isSuccess ? query.data.profile : null;
    return known && known.facts > 0 ? known : undefined;
  };
  return (
    <span class="relative block size-full">
      <Show when={profile()}>
        {(own) => (
          <SignDrawing
            linesOf={(area) =>
              smallSignLines(own().areas.find((one) => one.area === area))
            }
            lineWidth={9}
            class="absolute -inset-[30%] size-[160%] max-w-none"
          />
        )}
      </Show>
      <span
        class="relative block size-full"
        classList={{ 'scale-[0.68]': profile() !== undefined }}
      >
        {props.children}
      </span>
    </span>
  );
}
