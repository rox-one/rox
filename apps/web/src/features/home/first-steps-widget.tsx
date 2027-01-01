import {
  createPersistedComposerDraft,
  HOME_CONVERSATION_DRAFT_KEY,
} from '@app/features/agents-view/primitives/composer-draft';
import { useOpenConnect } from '@app/features/work-connections/use-open-connect';
import { useWorkConnections } from '@app/features/work-connections/use-work-connections';
import { type TranslationKey, t } from '@app/lib/i18n';
import { useHandleFileUpload } from '@app/util/handleFileUpload';
import { toast } from '@core/component/Toast/Toast';
import { useUserId } from '@core/context/user';
import { useEmailLinks } from '@core/email-link';
import { fireAndForget } from '@core/util/fireAndForget';
import { openFilePicker } from '@core/util/upload';
import { claimRoxAddress, RoxAddressTaken } from '@queries/auth/rox-address';
import { invalidateUserInfo, useUserInfoQuery } from '@queries/auth/user-info';
import {
  formatStorageBytes,
  invalidateUserQuota,
  useUserQuotaQuery,
} from '@queries/auth/user-quota';
import { queryReadyGate } from '@queries/gate';
import { Button } from '@ui';
import { createMemo, For, Show } from 'solid-js';
import { FirstSteps } from './components/FirstSteps';
import { useHomeSurface, useWidgetState } from './context/home-surface-context';
import { FIRST_STEPS, stepsDone } from './core/first-steps';
import { useHomeNavigation } from './home-navigation';

const ID = 'first-steps';

const STARTERS = [
  { label: 'home.starterTable', prompt: 'home.starterTablePrompt' },
  { label: 'home.starterMail', prompt: 'home.starterMailPrompt' },
  { label: 'home.starterSite', prompt: 'home.starterSitePrompt' },
  { label: 'home.starterCode', prompt: 'home.starterCodePrompt' },
] as const satisfies readonly Record<'label' | 'prompt', TranslationKey>[];

/** Puts a ready request in Home's composer, for the person to finish. */
function Starters() {
  const { draft, setDraft } = createPersistedComposerDraft(
    HOME_CONVERSATION_DRAFT_KEY,
    useUserId()
  );
  // Never over words of the person's own.
  const free = () =>
    !draft().trim() || STARTERS.some(({ prompt }) => t(prompt) === draft());
  return (
    <Show when={free()}>
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-sm text-ink-muted">{t('home.startersTitle')}</span>
        <For each={STARTERS}>
          {(starter) => (
            <Button
              variant="secondary"
              size="sm"
              aria-pressed={draft() === t(starter.prompt)}
              onClick={() => setDraft(t(starter.prompt))}
            >
              {t(starter.label)}
            </Button>
          )}
        </For>
      </div>
    </Show>
  );
}

/** What makes Rox the person's own, until they hide it. */
export function FirstStepsWidget(props: {
  onHide: () => void;
  /** Home shows the composer, which the ready requests go to. */
  composer: boolean;
}) {
  const navigation = useHomeNavigation();
  const surface = useHomeSurface();
  const connections = useWorkConnections();
  const openConnect = useOpenConnect();
  const { initEmailLink } = useEmailLinks();
  const user = useUserInfoQuery();
  const quota = useUserQuotaQuery();
  const upload = useHandleFileUpload();

  const handle = () =>
    queryReadyGate(user) ? (user.data.handle ?? undefined) : undefined;
  const account = () => (queryReadyGate(quota) ? quota.data : undefined);
  const space = () => {
    const bytes = account()?.quota_bytes;
    return bytes ? formatStorageBytes(bytes) : undefined;
  };
  const done = createMemo(() =>
    stepsDone({
      address: handle(),
      files: account()?.documents,
      connections: connections(),
    })
  );
  const left = () => FIRST_STEPS.filter((step) => !done()[step]).length;
  useWidgetState(ID, () =>
    queryReadyGate(user) && queryReadyGate(quota) ? 'ready' : undefined
  );

  const claim = async (name: string) => {
    try {
      await claimRoxAddress(name);
    } catch (cause) {
      toast.failure(
        t(
          cause instanceof RoxAddressTaken
            ? 'settingsRoxMailbox.nameTaken'
            : 'settingsRoxMailbox.nameFailed'
        )
      );
      return;
    }
    const opened = await initEmailLink();
    if (opened.isErr()) toast.failure(t('settingsRoxMailbox.savedNotOpened'));
    await invalidateUserInfo();
  };
  const pickFiles = () =>
    openFilePicker({ multiple: true, nativeUpload: true }, async (files) => {
      await upload(files, false);
      fireAndForget(invalidateUserQuota(), 'home-first-steps');
    });
  const used =
    <Args extends unknown[], Result>(act: (...args: Args) => Result) =>
    (...args: Args) => {
      surface.count(ID, 'open_item');
      return act(...args);
    };

  return (
    <section
      data-testid={`${ID}-widget`}
      aria-label={t('home.stepsTitle')}
      class="@container/steps flex h-full flex-col gap-4 py-1"
    >
      <Show when={props.composer}>
        <Starters />
      </Show>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="px-1 text-sm font-medium text-ink">
          {left() > 0 ? t('home.stepsTitle') : t('home.stepsAllDone')}
        </h2>
        <Button variant="ghost" size="sm" onClick={() => props.onHide()}>
          {t('home.stepsHide')}
        </Button>
      </div>
      <Show when={left() > 0}>
        <FirstSteps
          done={done()}
          address={handle()}
          addressKnown={queryReadyGate(user)}
          space={space()}
          connections={connections()}
          onClaim={used(claim)}
          onOpenMail={used(() => navigation.openSection('mail'))}
          onUpload={used(pickFiles)}
          onConnect={used(openConnect)}
        />
      </Show>
    </section>
  );
}
