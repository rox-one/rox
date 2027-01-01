import {
  SettingsCard,
  SettingsRow,
  SettingsSection,
} from '@app/features/settings/primitives';
import { formatLocale, t } from '@app/lib/i18n';
import { toast } from '@core/component/Toast/Toast';
import { fireAndForget } from '@core/util/fireAndForget';
import type {
  LookRecord,
  Refusal,
} from '@service-scheduled-action/generated/schemas';
import { Button } from '@ui';
import { createSignal, For, Show } from 'solid-js';
import { Loaded } from '../components/loaded';
import {
  type InitiativeHistorySource,
  type Read,
  useBotProfile,
} from '../context/bot-profile-context';
import { shownTitle } from '../core/initiative-answers';
import type { ProfileTabProps } from '../views/shared/tabs';

/** How many looks show before the rest is asked for. */
const SHOWN_LOOKS = 5;

function RefusalRow(props: {
  refusal: Refusal;
  forget: InitiativeHistorySource['forget'];
}) {
  const [saving, setSaving] = createSignal(false);
  const title = () => shownTitle(props.refusal.title);

  const allow = async () => {
    setSaving(true);
    const outcome = await props.forget(props.refusal.id);
    setSaving(false);
    if (!outcome.ok) toast.failure(t('botInitiative.allowFailed'));
  };

  return (
    <SettingsRow
      label={<span class="break-words">{title()}</span>}
      description={
        props.refusal.similar
          ? t('botInitiative.refusalSimilar')
          : t('botInitiative.refusalThis')
      }
    >
      <Button
        variant="secondary"
        size="sm"
        aria-label={t('botInitiative.allowNamed', { title: title() })}
        disabled={saving()}
        onClick={() => fireAndForget(allow(), 'bot-profile')}
      >
        {t('botInitiative.allow')}
      </Button>
    </SettingsRow>
  );
}

function LookRow(props: { look: LookRecord; timeZone: string }) {
  const at = () =>
    new Intl.DateTimeFormat(formatLocale(), {
      timeZone: props.timeZone,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(props.look.at));

  return (
    <li class="grid min-w-0 gap-0.5 py-2 text-sm">
      <div class="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3">
        <span class="text-ink">
          {t(`botInitiative.outcome_${props.look.outcome}`)}
        </span>
        <span class="text-xs text-ink-muted">
          <time dateTime={props.look.at}>{at()}</time>
          {` · ${t(`botInitiative.reason_${props.look.reason}`)}`}
        </span>
      </div>
      {/* The bot's own words, shown as plain text. */}
      <Show when={props.look.note}>
        {(note) => <span class="break-words text-ink-muted">{note()}</span>}
      </Show>
    </li>
  );
}

function Looks(props: { looks: readonly LookRecord[] }) {
  const { capabilities } = useBotProfile();
  const timeZone = capabilities.timeZone();
  const [all, setAll] = createSignal(false);
  const shown = () => (all() ? props.looks : props.looks.slice(0, SHOWN_LOOKS));

  return (
    <>
      <ul class="grid min-w-0 divide-y divide-edge-muted">
        <For each={shown()}>
          {(look) => <LookRow look={look} timeZone={timeZone()} />}
        </For>
      </ul>
      <Show when={shown().length < props.looks.length}>
        <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
          {t('botInitiative.historyAll')}
        </Button>
      </Show>
    </>
  );
}

/** Nothing to show is no reason for a section; a failed read is. */
function worthShowing(read: Read<readonly unknown[]>): boolean {
  return read.status() === 'failed' || (read.data()?.length ?? 0) > 0;
}

/** What the bot was told not to suggest, and what it did on its own. */
export function InitiativeHistorySections(props: ProfileTabProps) {
  const { capabilities } = useBotProfile();
  const source = capabilities.initiativeHistory(() => props.bot.id);

  return (
    <>
      <Show when={worthShowing(source.refusals)}>
        <SettingsSection
          title={t('botInitiative.refusals')}
          description={t('botInitiative.refusalsDescription')}
        >
          <Loaded
            read={source.refusals}
            label={t('botInitiative.refusals')}
            control="button"
          >
            {(refusals) => (
              <SettingsCard>
                <For each={refusals()}>
                  {(refusal) => (
                    <RefusalRow refusal={refusal} forget={source.forget} />
                  )}
                </For>
              </SettingsCard>
            )}
          </Loaded>
        </SettingsSection>
      </Show>
      <Show when={worthShowing(source.looks)}>
        <SettingsSection
          title={t('botInitiative.history')}
          description={t('botInitiative.historyDescription')}
        >
          <Loaded read={source.looks} label={t('botInitiative.history')}>
            {(looks) => <Looks looks={looks()} />}
          </Loaded>
        </SettingsSection>
      </Show>
    </>
  );
}
