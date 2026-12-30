import { useAnalytics } from '@app/lib/analytics/analytics-context';
import {
  type DemoCase,
  dismissDemo,
  enterDemo,
  sampleTaskKey,
  watchFirstTask,
} from '@app/lib/analytics/demoJourney';
import { t } from '@app/lib/i18n';
import { useSplitLayout } from '@components/app/split-layout/layout';
import { useUserInfoQuery } from '@queries/auth/user-info';
import { createEffect, createSignal, onCleanup, Show } from 'solid-js';

const samples = {
  support: ['common.demoSupportTitle', 'common.demoSupportBody'],
  contract: ['common.demoContractTitle', 'common.demoContractBody'],
  meeting: ['common.demoMeetingTitle', 'common.demoMeetingBody'],
} as const;

/** A non-modal invitation. Opening a sample only prefills the ordinary composer. */
export function DemoContinuation() {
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
  const open = (example: DemoCase) => {
    const [title, body] = samples[example];
    const handle = popoverSplit({
      type: 'component',
      id: 'task-compose',
      params: {
        initialTitle: t(title),
        initialContent: t(body),
        composerContext: { key: sampleTaskKey(example) },
      },
    });
    if (handle) dismiss();
  };
  return (
    <Show when={demo()} keyed>
      {(example) => (
        <aside
          aria-labelledby="rox-demo-title"
          class="fixed bottom-[max(5rem,env(safe-area-inset-bottom))] right-4 z-50 flex w-96 max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-xl border border-edge bg-panel p-4 text-sm text-ink shadow-xl"
        >
          <h2 id="rox-demo-title" class="font-medium">
            {t(samples[example][0])}
          </h2>
          <p>{t('common.demoInvitation')}</p>
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              class="rounded-lg bg-ink px-3 py-2 text-panel"
              onClick={() => open(example)}
            >
              {t('common.demoOpen')}
            </button>
            <button
              type="button"
              class="rounded-lg px-3 py-2 underline"
              onClick={dismiss}
            >
              {t('common.demoSkip')}
            </button>
          </div>
        </aside>
      )}
    </Show>
  );
}
