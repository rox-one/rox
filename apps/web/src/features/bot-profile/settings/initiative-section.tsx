import {
  SettingsCard,
  SettingsRow,
  SettingsSection,
} from '@app/features/settings/primitives';
import { formatLocale, t } from '@app/lib/i18n';
import { toast } from '@core/component/Toast/Toast';
import { fireAndForget } from '@core/util/fireAndForget';
import CheckIcon from '@icon/system/regular/check.svg';
import { Button, OptionSelect, ToggleSwitch } from '@ui';
import { createSignal, For, Show } from 'solid-js';
import { Loaded } from '../components/loaded';
import { useBotProfile } from '../context/bot-profile-context';
import {
  hoursBetween,
  type Initiative,
  looksChoices,
  PROPOSAL_KINDS,
  toggledKind,
} from '../core/initiative';
import { openTwin } from '../open-twin';
import type { ProfileTabProps } from '../views/shared/tabs';

/** `hour` of a day as the reader's clock shows it, 24 as the midnight after. */
function formatHour(hour: number): string {
  return new Intl.DateTimeFormat(formatLocale(), {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(2000, 0, 1, hour));
}

function SwitchRow(props: {
  label: string;
  description?: string;
  checked: boolean;
  disabled: boolean;
  onChange(checked: boolean): void;
}) {
  return (
    <SettingsRow label={props.label} description={props.description}>
      <ToggleSwitch
        size="md"
        label={props.label}
        labelClass="sr-only"
        checked={props.checked}
        disabled={props.disabled}
        onChange={props.onChange}
      />
    </SettingsRow>
  );
}

function NumberSelect(props: {
  label: string;
  value: number;
  choices: number[];
  format(value: number): string;
  disabled: boolean;
  onChange(value: number): void;
}) {
  return (
    <OptionSelect
      label={props.label}
      class="w-28"
      options={props.choices.map((value) => ({
        value: String(value),
        label: props.format(value),
      }))}
      value={String(props.value)}
      disabled={props.disabled}
      onChange={(value) => props.onChange(Number(value))}
    />
  );
}

/** The most messages an owner's bots write first in a day, all together.
 * The server holds them to it (`MESSAGES_A_DAY` in `initiative/pace.rs`). */
const MESSAGES_A_DAY = 2;

/** When the bot looks around on its own and what it may bring. */
function PlanRows(props: {
  initiative: Initiative;
  saving: boolean;
  change(change: Partial<Initiative>): void;
}) {
  const plan = () => props.initiative;

  return (
    <>
      {/* One reason to look has to stay: without any, the switch above is the
          one to turn off. */}
      <SwitchRow
        label={t('botProfile.initiativeOnSchedule')}
        description={t('botProfile.initiativeOnScheduleDescription')}
        checked={plan().onSchedule}
        disabled={props.saving || !plan().onEvents}
        onChange={(onSchedule) => props.change({ onSchedule })}
      />
      <SwitchRow
        label={t('botProfile.initiativeOnEvents')}
        description={t('botProfile.initiativeOnEventsDescription')}
        checked={plan().onEvents}
        disabled={props.saving || !plan().onSchedule}
        onChange={(onEvents) => props.change({ onEvents })}
      />
      <SettingsRow
        stackOnNarrow
        align="start"
        label={t('botProfile.initiativeKinds')}
        description={t('botProfile.initiativeKindsDescription')}
      >
        <div
          role="group"
          aria-label={t('botProfile.initiativeKinds')}
          class="flex max-w-full flex-wrap gap-1.5 @[460px]:justify-end"
        >
          <For each={PROPOSAL_KINDS}>
            {(kind) => {
              const chosen = () => plan().kinds.includes(kind);
              return (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  aria-pressed={chosen()}
                  disabled={
                    props.saving || (chosen() && plan().kinds.length === 1)
                  }
                  onClick={() =>
                    props.change({ kinds: toggledKind(plan().kinds, kind) })
                  }
                >
                  <Show when={chosen()}>
                    <CheckIcon class="size-3.5" aria-hidden="true" />
                  </Show>
                  {t(`botProfile.initiativeKind_${kind}`)}
                </Button>
              );
            }}
          </For>
        </div>
      </SettingsRow>
      <SettingsRow
        stackOnNarrow
        label={t('botProfile.initiativeHours')}
        description={t('botProfile.initiativeHoursDescription')}
      >
        <div class="flex items-center gap-2">
          <NumberSelect
            label={t('botProfile.initiativeFrom')}
            value={plan().fromHour}
            choices={hoursBetween(0, plan().untilHour - 1)}
            format={formatHour}
            disabled={props.saving}
            onChange={(fromHour) => props.change({ fromHour })}
          />
          <span aria-hidden="true" class="text-ink-muted">
            –
          </span>
          <NumberSelect
            label={t('botProfile.initiativeUntil')}
            value={plan().untilHour}
            choices={hoursBetween(plan().fromHour + 1, 24)}
            format={formatHour}
            disabled={props.saving}
            onChange={(untilHour) => props.change({ untilHour })}
          />
        </div>
      </SettingsRow>
      <SwitchRow
        label={t('botProfile.initiativeWeekends')}
        checked={plan().weekends}
        disabled={props.saving}
        onChange={(weekends) => props.change({ weekends })}
      />
      <Show when={plan().onEvents}>
        <SettingsRow
          label={t('botProfile.initiativeLooks')}
          description={t('botProfile.initiativeLooksDescription')}
        >
          <NumberSelect
            label={t('botProfile.initiativeLooks')}
            value={plan().eventLooksADay}
            choices={looksChoices(plan().eventLooksADay)}
            format={String}
            disabled={props.saving}
            onChange={(eventLooksADay) => props.change({ eventLooksADay })}
          />
        </SettingsRow>
      </Show>
      <SettingsRow
        label={t('botProfile.initiativePace')}
        description={t('botProfile.initiativePaceDescription')}
      >
        <span class="text-ink-muted text-sm tabular-nums">
          {MESSAGES_A_DAY}
        </span>
      </SettingsRow>
      <SettingsRow
        label={t('botInitiative.questions')}
        description={t('botInitiative.questionsDescription')}
      >
        <Button
          variant="secondary"
          size="sm"
          class="touch:h-11"
          onClick={openTwin}
        >
          {t('botInitiative.openProfile')}
        </Button>
      </SettingsRow>
    </>
  );
}

/** Whether the bot looks around on its own and suggests work in its chat. */
export function InitiativeSection(props: ProfileTabProps) {
  const { capabilities } = useBotProfile();
  const source = capabilities.initiative(() => props.bot.id);
  // What was just chosen, until the server's answer is read.
  const [chosen, setChosen] = createSignal<Partial<Initiative>>();
  const saving = () => chosen() !== undefined;

  const save = async (change: Partial<Initiative>, enabled: boolean) => {
    setChosen(change);
    const outcome = await source.change({ enabled, ...change });
    setChosen(undefined);
    if (!outcome.ok) toast.failure(t('botProfile.saveFailed'));
  };

  return (
    <SettingsSection
      title={t('botProfile.initiative')}
      description={t('botProfile.initiativeDescription')}
    >
      <Loaded
        read={source.initiative}
        label={t('botProfile.initiativeLoading')}
        rows={1}
        control="toggle"
      >
        {(saved) => {
          const initiative = (): Initiative => ({ ...saved(), ...chosen() });
          const change = (change: Partial<Initiative>) =>
            fireAndForget(save(change, saved().enabled), 'bot-profile');
          return (
            <SettingsCard>
              <SwitchRow
                label={t('botProfile.initiativeLabel')}
                description={t(
                  initiative().unavailable
                    ? 'botProfile.initiativeUnavailable'
                    : 'botProfile.initiativeCost'
                )}
                checked={initiative().enabled}
                disabled={
                  saving() ||
                  (initiative().unavailable && !initiative().enabled)
                }
                onChange={(enabled) => change({ enabled })}
              />
              <Show when={initiative().enabled}>
                <PlanRows
                  initiative={initiative()}
                  saving={saving()}
                  change={change}
                />
              </Show>
            </SettingsCard>
          );
        }}
      </Loaded>
    </SettingsSection>
  );
}
