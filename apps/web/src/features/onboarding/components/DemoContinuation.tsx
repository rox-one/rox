import { type DemoCase, sampleTaskKey } from '@app/lib/analytics/demoJourney';
import { t } from '@app/lib/i18n';

const samples = {
  support: ['common.demoSupportTitle', 'common.demoSupportBody'],
  contract: ['common.demoContractTitle', 'common.demoContractBody'],
  meeting: ['common.demoMeetingTitle', 'common.demoMeetingBody'],
} as const;

type SampleDraft = {
  initialTitle: string;
  initialContent: string;
  composerContext: { key: string };
};

export function DemoContinuation(props: {
  example: DemoCase;
  onOpen: (draft: SampleDraft) => void;
  onSkip: () => void;
}) {
  const open = () => {
    const [title, body] = samples[props.example];
    props.onOpen({
      initialTitle: t(title),
      initialContent: t(body),
      composerContext: { key: sampleTaskKey(props.example) },
    });
  };
  return (
    <aside
      aria-labelledby="rox-demo-title"
      class="fixed bottom-[max(5rem,env(safe-area-inset-bottom))] right-4 z-50 flex w-96 max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-xl border border-edge bg-panel p-4 text-sm text-ink shadow-xl"
    >
      <h2 id="rox-demo-title" class="font-medium">
        {t(samples[props.example][0])}
      </h2>
      <p>{t('common.demoInvitation')}</p>
      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          class="rounded-lg bg-ink px-3 py-2 text-panel"
          onClick={open}
        >
          {t('common.demoOpen')}
        </button>
        <button
          type="button"
          class="rounded-lg px-3 py-2 underline"
          onClick={props.onSkip}
        >
          {t('common.demoSkip')}
        </button>
      </div>
    </aside>
  );
}
