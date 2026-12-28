import { t } from '@app/lib/i18n';
import { FloatRegion } from '@components/app/mobile/float-regions/FloatRegion';
import { Skeleton } from '@ui';
import { Show } from 'solid-js';
import { ChannelInputContainer } from '../Input/ChannelInputContainer';

export function ChannelComposerSkeleton(props: { class?: string }) {
  return (
    <ChannelInputContainer class={props.class} holdsPrompts={false}>
      <Skeleton.Root
        label={t('channelView.loadingComposer')}
        class="macro-message-width"
      >
        <Skeleton.Box radius="full" class="h-[48.75px] w-full touch:h-12.5" />
      </Skeleton.Root>
    </ChannelInputContainer>
  );
}

/**
 * A conversation while its target resolves or its messages load: messages
 * anchored to the bottom, as a channel scrolls, above the composer.
 *
 * On touch the loaded composer floats above the dock, replacing the page's New
 * button, so the skeleton takes that spot from the first frame. `inPlace` is
 * for a surface whose composer stays in its own layout (a call's panel).
 */
export function ChannelLoading(props: {
  composerClass?: string;
  inPlace?: boolean;
}) {
  return (
    <Skeleton.Root
      label={t('channelView.loadingConversation')}
      class="flex min-h-0 flex-1 flex-col justify-end gap-2 overflow-hidden touch:pt-(--mobile-content-inset-top) touch:pb-(--mobile-content-inset-bottom)"
    >
      <Show when={!props.inPlace}>
        <FloatRegion region="accessory">
          <div />
        </FloatRegion>
      </Show>
      <span class="flex w-full shrink-0 justify-center">
        <Skeleton.List
          variant="channel-message"
          count={3}
          class="macro-message-width"
        />
      </span>
      <ChannelComposerSkeleton class={props.composerClass} />
    </Skeleton.Root>
  );
}

export function ChannelBlockLoading() {
  return (
    <div class="flex h-full min-h-0 flex-col px-2 touch:px-0">
      <ChannelLoading />
    </div>
  );
}

/** Before the route mounts its ChannelDetailLayout body and its gutters. */
export function ChannelDetailLoading() {
  return (
    <div class="flex min-h-0 flex-1 flex-col px-2">
      <ChannelLoading />
    </div>
  );
}
