import { HomeWidgetFrame } from '@app/features/home/bento/HomeWidgetFrame';
import {
  useHomeSurface,
  useWidgetState,
} from '@app/features/home/context/home-surface-context';
import { useHomeNavigation } from '@app/features/home/home-navigation';
import { t } from '@app/lib/i18n';
import { Button, Skeleton } from '@ui';
import { Match, Show, Switch } from 'solid-js';
import { FactRow } from '../components/fact-row';
import { SignDrawing } from '../components/sign-drawing';
import { smallSignLines } from '../core/drawing';
import { unjudged } from '../core/profile';
import {
  useProfileChanges,
  useProfileFactsQuery,
  useProfileStateQuery,
} from '../queries/living-profile';

const ID = 'living-profile';

/** On Home: the sign, how often guesses come true, and one to judge. */
export function LivingProfileWidget() {
  const navigation = useHomeNavigation();
  const surface = useHomeSurface();
  const state = useProfileStateQuery();
  const profile = () => (state.isSuccess ? state.data.profile : undefined);
  const facts = useProfileFactsQuery(() => !!profile());
  const changes = useProfileChanges();
  const guess = () => unjudged(facts.isSuccess ? facts.data.facts : []).at(0);
  const open = () => {
    surface.count(ID, 'open_item');
    navigation.openSection(ID);
  };
  useWidgetState(ID, () => {
    if (state.isError) return 'error';
    if (!state.isSuccess) return undefined;
    return profile()?.facts ? 'ready' : 'empty';
  });
  return (
    <HomeWidgetFrame
      id={ID}
      actions={[{ label: t('livingProfile.widgetOpen'), onClick: open }]}
    >
      <Switch
        fallback={
          <Skeleton.Root label={t('common.loading')}>
            <Skeleton.Box radius="lg" class="h-24 w-full" />
          </Skeleton.Root>
        }
      >
        <Match when={state.isError}>
          <p class="text-sm text-ink-muted">{t('livingProfile.loadFailed')}</p>
        </Match>
        <Match when={profile() === null}>
          <div class="flex flex-col items-start gap-3">
            <p class="text-sm leading-5 text-ink-muted">
              {t('livingProfile.widgetOff')}
            </p>
            <Button
              variant="secondary"
              size="sm"
              class="touch:h-11"
              onClick={open}
            >
              {t('livingProfile.widgetSetUp')}
            </Button>
          </div>
        </Match>
        <Match when={profile()}>
          {(own) => (
            <div class="@container flex flex-col gap-2">
              <div class="flex items-center gap-4">
                <SignDrawing
                  linesOf={(area) =>
                    smallSignLines(own().areas.find((one) => one.area === area))
                  }
                  lineWidth={4}
                  class="size-24 shrink-0"
                />
                <div class="flex min-w-0 flex-col gap-1">
                  <span class="text-sm font-medium text-ink">
                    {t('livingProfile.factsCount', { count: own().facts })}
                  </span>
                  <Show when={own().accuracy.checked > 0}>
                    <span class="text-sm text-ink-muted">
                      {t('livingProfile.widgetHits', {
                        hits: own().accuracy.hits,
                        checked: own().accuracy.checked,
                      })}
                    </span>
                  </Show>
                  <Show when={own().facts === 0}>
                    <span class="text-sm text-ink-muted">
                      {own().settings.lastReadAt
                        ? t('livingProfile.nothingYetText')
                        : t('livingProfile.firstReadText')}
                    </span>
                  </Show>
                </div>
              </div>
              <Show when={guess()}>
                {(fact) => (
                  <ul aria-label={t('livingProfile.review')}>
                    <FactRow
                      fact={fact()}
                      showArea
                      saving={
                        changes.confirm.isPending || changes.forget.isPending
                      }
                      onOpen={open}
                      onConfirm={() =>
                        changes.confirm.mutate({ id: fact().id })
                      }
                      onForget={() => changes.forget.mutate({ id: fact().id })}
                    />
                  </ul>
                )}
              </Show>
            </div>
          )}
        </Match>
      </Switch>
    </HomeWidgetFrame>
  );
}
