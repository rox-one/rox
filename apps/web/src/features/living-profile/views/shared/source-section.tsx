import { t } from '@app/lib/i18n';
import { Card, ToggleSwitch } from '@ui';
import { For, Show } from 'solid-js';
import { AreaName } from '../../components/area-name';
import { sourceLabel, sourceText } from '../../components/labels';
import { Section } from '../../components/section';
import { SourceIcon } from '../../components/source-icon';
import { isSwitchable, type ProfileOverview } from '../../core/profile';
import type { ProfileSource } from '../../core/route';
import type { ProfileScreen } from '../../primitives/profile-screen';
import { FactList } from './fact-list';
import { switchSource } from './sources-section';

/** One source: what is read from it and everything it told. */
export function SourceSection(props: {
  screen: ProfileScreen;
  profile: ProfileOverview;
  source: ProfileSource;
}) {
  const isOn = () => props.profile.settings.sources.includes(props.source);
  const shares = () =>
    (
      props.profile.sources.find((own) => own.source === props.source)?.areas ??
      []
    ).filter((share) => share.facts > 0);
  const facts = () =>
    (props.screen.facts.data()?.facts ?? []).filter((fact) =>
      fact.sources.includes(props.source)
    );
  return (
    <div class="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <Card variant="raised" class="gap-4 p-4 @2xl:p-5">
        <div class="flex items-center gap-3">
          <SourceIcon
            source={props.source}
            class="size-6 shrink-0 text-ink-muted"
          />
          <div class="flex min-w-0 flex-1 flex-col">
            <h1 class="text-lg font-semibold text-ink">
              {sourceLabel(props.source)}
            </h1>
            <p class="text-sm text-ink-muted">{sourceText(props.source)}</p>
          </div>
          <Show when={isSwitchable(props.source)}>
            <ToggleSwitch
              size="md"
              label={sourceLabel(props.source)}
              labelClass="sr-only"
              checked={isOn()}
              disabled={
                props.screen.changes.save.pending() !== undefined ||
                !props.screen.facts.data()
              }
              onChange={(on) => {
                void switchSource(props.screen, props.source, on);
              }}
            />
          </Show>
        </div>
        <Show when={shares().length > 0}>
          <div class="flex flex-col gap-2">
            <h2 class="text-xs font-medium text-ink-muted">
              {t('livingProfile.sourceShares')}
            </h2>
            <ul class="flex flex-wrap gap-1.5">
              <For each={shares()}>
                {(share) => (
                  <li>
                    <button
                      type="button"
                      class="flex h-8 items-center gap-2 rounded-full bg-control px-3 text-sm text-ink outline-none not-touch:hover:bg-hover keyboard:focus-visible:ring-2 keyboard:focus-visible:ring-edge-focus touch:h-11"
                      onClick={() =>
                        props.screen.open({ kind: 'area', area: share.area })
                      }
                    >
                      <AreaName area={share.area} />
                      <span class="text-ink-muted tabular-nums">
                        {share.facts}
                      </span>
                    </button>
                  </li>
                )}
              </For>
            </ul>
          </div>
        </Show>
      </Card>
      <Section
        title={t('livingProfile.sourceFacts')}
        text={
          facts().length === 0 ? t('livingProfile.sourceFactsNone') : undefined
        }
      >
        <FactList screen={props.screen} facts={facts()} showArea />
      </Section>
    </div>
  );
}
