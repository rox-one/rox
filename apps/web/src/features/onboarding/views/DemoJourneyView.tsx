import { useAnalytics } from '@app/lib/analytics/analytics-context';
import {
  type DemoCase,
  dismissDemo,
  enterDemo,
  watchFirstTask,
} from '@app/lib/analytics/demoJourney';
import { useSplitLayout } from '@components/app/split-layout/layout';
import { useUserInfoQuery } from '@queries/auth/user-info';
import { createEffect, createSignal, onCleanup, Show } from 'solid-js';
import { DemoContinuation } from '../components/DemoContinuation';

/** A non-modal invitation. Opening a sample only prefills the ordinary composer. */
export function DemoJourneyView() {
  const { popoverSplit } = useSplitLayout();
  const info = useUserInfoQuery();
  const analytics = useAnalytics();
  const [demo, setDemo] = createSignal<DemoCase>();
  createEffect(() => {
    const user = info.isSuccess ? info.data : undefined;
    if (user?.authenticated !== true || user.isAgent || !user.tutorialComplete)
      return;
    const track = (event: string, data: Record<string, unknown>) =>
      analytics.track(event, data, ['posthog']);
    setDemo(enterDemo(track));
    onCleanup(watchFirstTask(track));
    onCleanup(() => setDemo(undefined));
  });
  const dismiss = () => {
    dismissDemo();
    setDemo(undefined);
  };

  return (
    <Show when={demo()} keyed>
      {(example) => (
        <DemoContinuation
          example={example}
          onSkip={dismiss}
          onOpen={(params) => {
            const handle = popoverSplit({
              type: 'component',
              id: 'task-compose',
              params,
            });
            if (handle) dismiss();
          }}
        />
      )}
    </Show>
  );
}
