import {
  type ListControlOption,
  ListFilterDropdown,
  type ListFilterGroup,
  MobileFilterDrawer,
  useViewControlHotkeys,
} from '@app/components/view-shell';
import { t } from '@app/lib/i18n';
import { HeaderActionGroup } from '@components/app/HeaderActionGroup';
import { useSplitPanelOrThrow } from '@components/app/split-layout/layoutUtils';
import { Accordion } from '@kobalte/core/accordion';
import { GithubIssueInvolvement } from '@service-auth/generated/schemas/githubIssueInvolvement';
import { createSignal, For } from 'solid-js';

type IssueFilterId = 'involvement' | 'repository';

export type ReviewsIssueControlProps = {
  repositories: ListControlOption<string>[];
  /** Chosen repository ids; none means every repository. */
  selectedRepositories: readonly string[];
  onRepositoryChange: (id: string, selected: boolean) => void;
  involvement: GithubIssueInvolvement;
  onInvolvementChange: (involvement: GithubIssueInvolvement) => void;
  onClearFilters: () => void;
};

const INVOLVEMENT_OPTIONS: ListControlOption<GithubIssueInvolvement>[] = [
  {
    id: 'any',
    get label() {
      return t('reviewsView.statusAll');
    },
  },
  {
    id: 'authored',
    get label() {
      return t('reviewsView.issueAuthored');
    },
  },
  {
    id: 'assigned',
    get label() {
      return t('reviewsView.issueAssigned');
    },
  },
  {
    id: 'involved',
    get label() {
      return t('reviewsView.issueInvolved');
    },
  },
];

const isInvolvement = (id: string): id is GithubIssueInvolvement =>
  Object.hasOwn(GithubIssueInvolvement, id);

const filterGroups = (
  props: ReviewsIssueControlProps
): ListFilterGroup<IssueFilterId, string>[] => [
  {
    id: 'involvement',
    label: t('reviewsView.issueInvolvement'),
    options: INVOLVEMENT_OPTIONS,
    selectionMode: 'single',
    defaultOptionId: 'any',
  },
  {
    id: 'repository',
    label: t('reviewsView.filterRepository'),
    options: props.repositories,
    searchPlaceholder: t('reviewsView.searchRepositories'),
  },
];

const selectedIds = (props: ReviewsIssueControlProps, group: IssueFilterId) =>
  group === 'involvement' ? [props.involvement] : props.selectedRepositories;

const change = (
  props: ReviewsIssueControlProps,
  group: IssueFilterId,
  id: string,
  selected: boolean
) => {
  if (group === 'repository') props.onRepositoryChange(id, selected);
  else if (isInvolvement(id)) props.onInvolvementChange(id);
};

const activeCount = (props: ReviewsIssueControlProps) =>
  props.selectedRepositories.length + (props.involvement === 'any' ? 0 : 1);

/** The filter menu above the GitHub issues, on desktop. */
export function ReviewsIssueControls(props: ReviewsIssueControlProps) {
  const panel = useSplitPanelOrThrow();
  const [open, setOpen] = createSignal(false);
  let trigger: HTMLButtonElement | undefined;
  useViewControlHotkeys({
    scopeId: panel.splitHotkeyScope,
    enabled: panel.isPanelActive,
    filter: {
      description: t('reviewsView.filterIssues'),
      run: () => {
        if (!trigger) return false;
        setOpen(true);
        return true;
      },
    },
  });
  return (
    <HeaderActionGroup label={t('reviewsView.filterIssues')} size="md">
      <ListFilterDropdown
        grouped
        size={activeCount(props) ? 'md' : 'icon-md'}
        label={t('reviewsView.filterIssues')}
        activeCount={activeCount(props)}
        groups={filterGroups(props)}
        open={open()}
        onOpenChange={setOpen}
        triggerRef={(element) => (trigger = element)}
        isSelected={(group, id) => selectedIds(props, group).includes(id)}
        selectedIds={(group) => selectedIds(props, group)}
        onSelectionChange={(group, id, selected) =>
          change(props, group, id, selected)
        }
        onClear={props.onClearFilters}
      />
    </HeaderActionGroup>
  );
}

/** The same filters in a drawer, for touch layouts. */
export function ReviewsIssueFilterDrawer(props: ReviewsIssueControlProps) {
  return (
    <MobileFilterDrawer
      triggerLabel={t('reviewsView.filterIssues')}
      label={t('reviewsView.filterIssues')}
      activeCount={activeCount(props)}
      onClear={props.onClearFilters}
    >
      <Accordion multiple collapsible defaultValue={['involvement']}>
        <div class="flex flex-col gap-3 pt-4">
          <For each={filterGroups(props)}>
            {(group) => (
              <MobileFilterDrawer.Section
                value={group.id}
                label={group.label}
                activeCount={
                  selectedIds(props, group.id).filter(
                    (id) => id !== group.defaultOptionId
                  ).length
                }
              >
                <For each={group.options}>
                  {(option) => (
                    <MobileFilterDrawer.Option
                      selectionMode={group.selectionMode}
                      checked={selectedIds(props, group.id).includes(option.id)}
                      onChange={(selected) =>
                        change(props, group.id, option.id, selected)
                      }
                    >
                      {option.label}
                    </MobileFilterDrawer.Option>
                  )}
                </For>
              </MobileFilterDrawer.Section>
            )}
          </For>
        </div>
      </Accordion>
    </MobileFilterDrawer>
  );
}
