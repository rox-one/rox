import { t } from '@app/lib/i18n';
import { Skeleton } from '@ui';
import { Suspense } from 'solid-js';
import { HomeWidgetFrame } from '../bento/HomeWidgetFrame';
import { HomeComposer } from '../home-agent-composer';
import { openStartedBeside } from '../home-navigation';

/** "Ask Rox" with the agents' own composer as its one surface. */
export function HomeAskComposer() {
  return (
    <HomeWidgetFrame id="ask-rox">
      <Suspense
        fallback={
          <Skeleton.Root label={t('aiStudio.loadingComposer')}>
            <Skeleton.Box radius="xl" class="min-h-24 w-full" />
          </Skeleton.Root>
        }
      >
        <HomeComposer
          compact
          autoFocus={false}
          sendLabel={t('home.askSend')}
          placeholder={t('home.askComposerPlaceholder')}
          onStarted={openStartedBeside}
        />
      </Suspense>
    </HomeWidgetFrame>
  );
}
