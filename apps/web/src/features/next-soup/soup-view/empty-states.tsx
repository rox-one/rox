import { DOCS_BASE } from '@app/constants/docs-links';
import type { ListView } from '@app/constants/list-views';
import {
  type CreatableName,
  useCreatableEnabled,
  useCreateAction,
} from '@app/features/command/Launcher';
import { t } from '@app/lib/i18n';
import { openNewChannelModal } from '@channel/CreateChannelModal';
import { useAddInboxFlow, useEmailLinksStatus } from '@core/email-link';
import { fireAndForget } from '@core/util/fireAndForget';
import EmptyStateAiGraphic from '@design/empty-state-ai.svg';
import EmptyStateCallsGraphic from '@design/empty-state-calls.svg';
import EmptyStateChannelsGraphic from '@design/empty-state-channels.svg';
import EmptyStateDocGraphic from '@design/empty-state-doc.svg';
import EmptyStateEmailGraphic from '@design/empty-state-email.svg';
import EmptyStateFolderGraphic from '@design/empty-state-folder.svg';
import EmptyStateInboxTrayGraphic from '@design/empty-state-inbox-tray.svg';
import EmptyStateInboxZeroGraphic from '@design/empty-state-inbox-zero.svg';
import EmptyStateNoFilterMatchGraphic from '@design/empty-state-no-filter-match.svg';
import EmptyStateNoSearchMatchGraphic from '@design/empty-state-no-search-match.svg';
import EmptyStateRoutinesGraphic from '@design/empty-state-routines.svg';
import EmptyStateTasksGraphic from '@design/empty-state-tasks.svg';
import PlusIcon from '@icon/system/regular/plus.svg';
import { EmptyStatePanel, FilteredHiddenBanner } from '@ui';
import { type Component, type JSXElement, Match, Switch } from 'solid-js';
import { FolderDropZone } from './FolderDropZone';
import { SearchEmptyState, SearchFilteredState } from './search-empty-state';
import { SearchStartState } from './search-start-state';
import { useSoupView } from './soup-view-context';

type FallbackContent = {
  title: string;
  graphic?: Component<{ class?: string }>;
  description?: JSXElement;
  create?: { label: string; blockName: CreatableName };
  documentationUrl?: string;
};

/** Whether a failed request has no trustworthy local result to render. */
export function shouldShowLoadError(options: {
  hasData: boolean;
  forceEmptyState: boolean;
}): boolean {
  return !options.hasData && !options.forceEmptyState;
}

const FALLBACK_CONTENT: Partial<Record<ListView, FallbackContent>> = {
  documents: {
    get title() {
      return t('emptyLists.documentsTitle');
    },
    graphic: EmptyStateDocGraphic,
    get description() {
      return t('emptyLists.documentsBody');
    },
    create: {
      get label() {
        return t('emptyLists.newDocument');
      },
      blockName: 'md',
    },
    documentationUrl: `${DOCS_BASE}/product/docs`,
  },
  channels: {
    get title() {
      return t('emptyLists.channelsTitle');
    },
    graphic: EmptyStateChannelsGraphic,
    get description() {
      return t('emptyLists.channelsBody');
    },
    create: {
      get label() {
        return t('emptyLists.newChannel');
      },
      blockName: 'channel',
    },
    documentationUrl: `${DOCS_BASE}/product/channels`,
  },
  calls: {
    get title() {
      return t('emptyLists.callsTitle');
    },
    graphic: EmptyStateCallsGraphic,
    get description() {
      return (
        <>
          {t('emptyLists.callsBody')}
          <br />
          {t('emptyLists.callsAgents')}
        </>
      );
    },
    documentationUrl: `${DOCS_BASE}/product/calls`,
  },
};

export function EmptyState(props: {
  content?: JSXElement;
  listView?: ListView;
  search?: boolean;
  hasRefinementsFromBase?: boolean;
  hasHiddenItems?: boolean;
  onClearFilters?: () => void;
}) {
  const runCreateAction = useCreateAction();
  const emailActive = useEmailLinksStatus();
  const startAddInbox = useAddInboxFlow();
  const soup = useSoupView();
  const isCreatableEnabled = useCreatableEnabled();

  const onConnectEmail = () => {
    fireAndForget(startAddInbox(), 'add-inbox');
  };

  return (
    <Switch>
      <Match when={props.search && props.listView === 'search'}>
        <SearchEmptyState
          filtered={props.hasRefinementsFromBase}
          onClearFilters={props.onClearFilters}
        />
      </Match>

      <Match when={props.search}>
        <EmptyStatePanel
          centered
          graphic={EmptyStateNoSearchMatchGraphic}
          title={
            soup.searchText().trim().length > 0
              ? t('searchResults.noResultsFor', {
                  query: soup.searchText().trim(),
                })
              : t('searchResults.noResults')
          }
          description={t('searchResults.noResultsHint')}
          documentationUrl={`${DOCS_BASE}/product/search`}
          documentationLabel={t('searchResults.documentation')}
        />
      </Match>

      <Match when={props.listView === 'search' && props.hasRefinementsFromBase}>
        <SearchFilteredState onClearFilters={props.onClearFilters} />
      </Match>

      <Match when={props.hasRefinementsFromBase}>
        <EmptyStatePanel
          centered
          graphic={EmptyStateNoFilterMatchGraphic}
          title={t('searchResults.noFilterMatches')}
          description={t('searchResults.noFilterMatchesAdjust')}
        >
          {props.onClearFilters && (
            <FilteredHiddenBanner
              hasHiddenItems={false}
              onClearFilters={props.onClearFilters}
            />
          )}
        </EmptyStatePanel>
      </Match>

      <Match when={props.content}>{props.content}</Match>

      {/* The Reminders tab is not an email surface, so it sits above the
          connect-email gate — its empty copy is the same with or without a
          linked inbox. */}

      <Match when={props.listView === 'home' && !emailActive()}>
        <EmptyStatePanel
          graphic={EmptyStateInboxTrayGraphic}
          title={t('emptyLists.inboxEmpty')}
          description={t('emptyLists.connectBody')}
          primaryAction={{
            label: t('emptyLists.connectEmail'),
            onClick: onConnectEmail,
          }}
          documentationUrl={`${DOCS_BASE}/product/home`}
        />
      </Match>

      <Match when={props.listView === 'mail' && !emailActive()}>
        <EmptyStatePanel
          graphic={EmptyStateEmailGraphic}
          title={t('emptyLists.connectYourEmail')}
          description={t('emptyLists.connectBody')}
          primaryAction={{
            label: t('emptyLists.connectEmail'),
            onClick: onConnectEmail,
          }}
          documentationUrl={`${DOCS_BASE}/product/email`}
        />
      </Match>

      <Match when={props.listView === 'home' && emailActive()}>
        {(() => {
          // Each inbox tab filters to a different slice, so the empty copy
          // should match: Signal is the important stuff, Noise is explicitly
          // the low-priority stuff, and All spans everything.
          const tab = soup.activeTab();
          const { title, description } =
            tab === 'noise'
              ? {
                  title: t('emptyLists.noNoise'),
                  description: (
                    <>
                      {t('emptyLists.noiseBody')}
                      <br />
                      {t('emptyLists.noiseClear')}
                    </>
                  ),
                }
              : tab === 'all'
                ? {
                    title: t('emptyLists.inboxZero'),
                    description: t('emptyLists.allCaughtUp'),
                  }
                : {
                    title: t('emptyLists.inboxZero'),
                    description: t('emptyLists.importantCaughtUp'),
                  };
          return (
            <EmptyStatePanel
              graphic={EmptyStateInboxTrayGraphic}
              title={title}
              description={description}
              documentationUrl={`${DOCS_BASE}/product/home`}
            />
          );
        })()}
      </Match>

      <Match when={props.listView === 'mail' && emailActive()}>
        <EmptyStatePanel
          graphic={EmptyStateInboxTrayGraphic}
          title={t('emptyLists.inboxZero')}
          description={t('emptyLists.mailCaughtUp')}
          documentationUrl={`${DOCS_BASE}/product/email`}
        />
      </Match>

      <Match when={props.listView === 'tasks'}>
        <EmptyStatePanel
          graphic={EmptyStateTasksGraphic}
          title={t('emptyLists.tasksTitle')}
          description={t('emptyLists.tasksBody')}
          primaryAction={{
            label: t('emptyLists.newTask'),
            icon: PlusIcon,
            onClick: () => runCreateAction('task'),
          }}
          documentationUrl={`${DOCS_BASE}/product/tasks`}
        />
      </Match>

      <Match
        when={props.listView === 'agents' && soup.activeTab() === 'routines'}
      >
        <EmptyStatePanel
          graphic={EmptyStateRoutinesGraphic}
          title={t('emptyLists.routinesTitle')}
          description={t('emptyLists.routinesBody')}
          primaryAction={{
            label: t('emptyLists.newRoutine'),
            icon: PlusIcon,
            onClick: () => runCreateAction('routine'),
          }}
          documentationUrl={`${DOCS_BASE}/product/agents`}
        />
      </Match>

      <Match
        when={props.listView === 'agents' && soup.activeTab() === 'skills'}
      >
        <EmptyStatePanel
          graphic={EmptyStateAiGraphic}
          title={t('emptyLists.skillsTitle')}
          description={t('emptyLists.skillsBody')}
          primaryAction={{
            label: t('emptyLists.newSkill'),
            icon: PlusIcon,
            onClick: () => runCreateAction('skill'),
          }}
          documentationUrl={`${DOCS_BASE}/product/agents`}
        />
      </Match>

      <Match when={props.listView === 'agents'}>
        <EmptyStatePanel
          graphic={EmptyStateAiGraphic}
          title={t('emptyLists.agentsTitle')}
          description={t('emptyLists.agentsBody')}
          primaryAction={{
            label: t('emptyLists.newAgent'),
            icon: PlusIcon,
            onClick: () => runCreateAction('agent'),
          }}
          documentationUrl={`${DOCS_BASE}/product/agents`}
        />
      </Match>

      <Match
        when={
          props.listView === 'folders' ||
          // The Files split (the `documents` list view) surfaces folders under
          // its own Folders tab, so honor that tab here too — otherwise it
          // would fall through to the generic "No documents" fallback.
          (props.listView === 'documents' && soup.activeTab() === 'folders')
        }
      >
        <EmptyStatePanel
          graphic={EmptyStateFolderGraphic}
          title={t('emptyLists.foldersTitle')}
          description={t('emptyLists.foldersBody')}
          primaryAction={{
            label: t('emptyLists.newFolder'),
            icon: PlusIcon,
            onClick: () => runCreateAction('project'),
          }}
          documentationUrl={`${DOCS_BASE}/product/drive`}
        >
          <FolderDropZone />
        </EmptyStatePanel>
      </Match>

      <Match when={props.listView === 'search'}>
        <SearchStartState />
      </Match>

      <Match when={true}>
        {(() => {
          const fallback = (props.listView &&
            FALLBACK_CONTENT[props.listView]) ?? {
            title: t('emptyLists.itemsTitle'),
          };
          // A gated creatable is not offered here either. Nothing else stops
          // this button: a view can be reachable while the thing it creates is
          // flagged off, and `runCreateAction` would then decline the click.
          const createAction = () => {
            const create = fallback.create;
            if (!create || !isCreatableEnabled(create.blockName)) {
              return undefined;
            }
            return {
              label: create.label,
              icon: PlusIcon,
              onClick: () => {
                if (props.listView === 'channels') {
                  openNewChannelModal();
                  return;
                }
                runCreateAction(create.blockName);
              },
            };
          };
          return (
            <EmptyStatePanel
              graphic={fallback.graphic ?? EmptyStateInboxZeroGraphic}
              title={fallback.title}
              description={fallback.description}
              primaryAction={createAction()}
              documentationUrl={fallback.documentationUrl}
            />
          );
        })()}
      </Match>
    </Switch>
  );
}
