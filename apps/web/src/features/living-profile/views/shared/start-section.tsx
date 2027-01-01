import { t } from '@app/lib/i18n';
import EyeSlashIcon from '@icon/system/regular/eye-slash.svg';
import QuestionIcon from '@icon/system/regular/question.svg';
import SparkleIcon from '@icon/system/regular/sparkle.svg';
import TrashIcon from '@icon/system/regular/trash.svg';
import UserIcon from '@icon/system/regular/user.svg';
import { Button } from '@ui';
import { type Component, createSignal } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { Section } from '../../components/section';
import { SourceSwitches } from '../../components/source-switches';
import { isSwitchable, SUGGESTED_SOURCES } from '../../core/profile';
import { PROFILE_SOURCES, type ProfileSource } from '../../core/route';
import type { ProfileScreen } from '../../primitives/profile-screen';

/** Before anything is read: what it is, what it reads, and the consent. */
export function StartSection(props: { screen: ProfileScreen }) {
  const [chosen, setChosen] =
    createSignal<readonly ProfileSource[]>(SUGGESTED_SOURCES);
  const isOn = (source: ProfileSource) => chosen().includes(source);
  const change = (source: ProfileSource, on: boolean) =>
    setChosen((own) =>
      on ? [...own, source] : own.filter((other) => other !== source)
    );
  const starting = () => props.screen.changes.save.pending() !== undefined;
  const words = PROFILE_SOURCES.filter(
    (source) => isSwitchable(source) && !SUGGESTED_SOURCES.includes(source)
  );
  return (
    <div class="mx-auto grid w-full max-w-5xl gap-4 @4xl:grid-cols-[1fr_1.1fr]">
      <div class="flex flex-col gap-5 py-2">
        <div class="flex flex-col gap-2">
          <h1 class="text-2xl font-semibold text-balance text-ink">
            {t('livingProfile.startTitle')}
          </h1>
          <p class="text-sm leading-6 text-ink-muted">
            {t('livingProfile.startText')}
          </p>
        </div>
        <section class="flex flex-col gap-3">
          <h2 class="text-sm font-semibold text-ink">
            {t('livingProfile.startRulesTitle')}
          </h2>
          <ul class="flex flex-col gap-3">
            <Rule icon={UserIcon}>{t('livingProfile.startRuleOwn')}</Rule>
            <Rule icon={SparkleIcon}>{t('livingProfile.startRuleAi')}</Rule>
            <Rule icon={EyeSlashIcon}>{t('livingProfile.startRuleNever')}</Rule>
            <Rule icon={TrashIcon}>{t('livingProfile.startRuleDelete')}</Rule>
            <Rule icon={QuestionIcon}>{t('livingProfile.startRuleUse')}</Rule>
          </ul>
        </section>
      </div>
      <Section title={t('livingProfile.startSources')}>
        <SourceSwitches
          sources={SUGGESTED_SOURCES}
          isOn={isOn}
          disabled={starting()}
          onChange={change}
        />
        <h3 class="pt-2 text-sm font-semibold text-ink">
          {t('livingProfile.startAlsoSources')}
        </h3>
        <SourceSwitches
          sources={words}
          isOn={isOn}
          disabled={starting()}
          onChange={change}
        />
        <Button
          variant="primary"
          size="lg"
          class="mt-2 touch:h-11"
          loading={starting()}
          disabled={starting()}
          onClick={() => props.screen.changes.save.run({ sources: chosen() })}
        >
          {t('livingProfile.start')}
        </Button>
      </Section>
    </div>
  );
}

function Rule(props: {
  icon: Component<{ class?: string }>;
  children: string;
}) {
  return (
    <li class="flex gap-3 text-sm leading-5 text-ink">
      <Dynamic
        component={props.icon}
        class="mt-0.5 size-4 shrink-0 text-ink-muted"
        aria-hidden="true"
      />
      <span>{props.children}</span>
    </li>
  );
}
