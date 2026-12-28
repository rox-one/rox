import { CollapsibleSection, ViewSidebar } from '@app/components/view-shell';
import { t } from '@app/lib/i18n';
import GitBranchIcon from '@icon/system/regular/git-branch.svg';
import PlusIcon from '@icon/system/regular/plus.svg';
import StackIcon from '@icon/system/regular/stack.svg';
import { selectSidebarTag } from '@property/tags/SidebarTagsSection';
import { makePersisted } from '@solid-primitives/storage';
import { Button } from '@ui';
import { createSignal, For, Show } from 'solid-js';
import {
  type ConnectedRepository,
  repositoryFullName,
  visibleRepositories,
} from '../core/connected-repositories';

export type ReviewsRepositoriesProps = {
  repositories: readonly ConnectedRepository[];
  /** Chosen repository ids; none means every repository. */
  selected: readonly string[];
  onSelectedChange: (ids: string[]) => void;
  /** Part of the list could not be read. */
  incomplete: boolean;
  onRetry: () => void;
  /** The next step to more repositories; omitted when the list offers it. */
  connect?: { label: string; onClick: () => void };
};

/**
 * The repositories pull requests and issues come from. Like Labels, choosing
 * one shows it alone and choosing it again shows all of them; the filter menu
 * chooses several.
 */
export function ReviewsRepositories(props: ReviewsRepositoriesProps) {
  const [open, setOpen] = makePersisted(createSignal(true), {
    name: 'reviews-repositories-open',
  });
  const [expanded, setExpanded] = createSignal(false);
  const shown = () =>
    visibleRepositories(props.repositories, props.selected, expanded());
  const hidden = () => props.repositories.length - shown().length;

  return (
    <CollapsibleSection.Root
      sectionId="repositories"
      sectionLabel={t('reviewsView.repositories')}
      open={open()}
      onOpenChange={setOpen}
    >
      <CollapsibleSection.Header>
        <CollapsibleSection.Trigger>
          <span class="min-w-0 truncate">{t('reviewsView.repositories')}</span>
          <CollapsibleSection.Indicator />
        </CollapsibleSection.Trigger>
      </CollapsibleSection.Header>
      <CollapsibleSection.Content>
        <ViewSidebar.Nav aria-label={t('reviewsView.repositories')}>
          <Show when={props.repositories.length > 0}>
            <ViewSidebar.Item
              active={props.selected.length === 0}
              onClick={() => props.onSelectedChange([])}
            >
              <ViewSidebar.Icon>
                <StackIcon class="size-4" />
              </ViewSidebar.Icon>
              <span class="truncate">{t('reviewsView.allRepositories')}</span>
            </ViewSidebar.Item>
          </Show>
          <For each={shown()}>
            {(repository) => (
              <ViewSidebar.Item
                title={repositoryFullName(repository)}
                aria-label={repositoryFullName(repository)}
                active={props.selected.includes(repository.id)}
                onClick={() =>
                  props.onSelectedChange(
                    selectSidebarTag(props.selected, repository.id)
                  )
                }
              >
                <ViewSidebar.Icon>
                  <GitBranchIcon class="size-4" />
                </ViewSidebar.Icon>
                <span class="min-w-0 truncate">{repository.name}</span>
                <span class="ml-auto min-w-0 max-w-1/2 shrink truncate pl-2 text-xs text-ink-extra-muted">
                  {repository.owner}
                </span>
              </ViewSidebar.Item>
            )}
          </For>
          <Show when={props.connect}>
            {(connect) => (
              <ViewSidebar.Item onClick={connect().onClick}>
                <ViewSidebar.Icon>
                  <PlusIcon class="size-4" />
                </ViewSidebar.Icon>
                <span class="truncate">{connect().label}</span>
              </ViewSidebar.Item>
            )}
          </Show>
        </ViewSidebar.Nav>
        {/* Buttons, not rows: a row closes the sidebar's sheet on a phone. */}
        <Show when={hidden() > 0 || expanded()}>
          <Button
            variant="ghost"
            size="xs"
            class="mx-1 mt-1"
            aria-expanded={expanded()}
            onClick={() => setExpanded((current) => !current)}
          >
            {expanded()
              ? t('reviewsView.showFewerRepositories')
              : t('reviewsView.showMoreRepositories', { count: hidden() })}
          </Button>
        </Show>
        <Show when={props.incomplete}>
          <div class="flex flex-wrap items-center gap-1 px-(--sidebar-item-inset) py-1 text-xs text-ink-muted">
            <span role="status">{t('reviewsView.repositoriesIncomplete')}</span>
            <Button variant="ghost" size="xs" onClick={props.onRetry}>
              {t('reviewsView.tryAgain')}
            </Button>
          </div>
        </Show>
      </CollapsibleSection.Content>
    </CollapsibleSection.Root>
  );
}
