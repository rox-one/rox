import { t } from '@app/lib/i18n';
import type { QuickActionTile, SectionQuickId } from './types';

export type SectionQuickMeta = {
  id: SectionQuickId;
  label: string;
  description: string;
};

export const SECTION_QUICK_ORDER: readonly SectionQuickId[] = [
  'tasks',
  'mail',
  'agents',
  'crm',
  'reviews',
  'passwords',
];

export const SECTION_QUICK_META: Record<SectionQuickId, SectionQuickMeta> = {
  tasks: {
    id: 'tasks',
    get label() {
      return t('sectionQuick.tasks');
    },
    get description() {
      return t('sectionQuick.tasksDescription');
    },
  },
  mail: {
    id: 'mail',
    get label() {
      return t('sectionQuick.mail');
    },
    get description() {
      return t('sectionQuick.mailDescription');
    },
  },
  agents: {
    id: 'agents',
    get label() {
      return t('sectionQuick.agents');
    },
    get description() {
      return t('sectionQuick.agentsDescription');
    },
  },
  crm: {
    id: 'crm',
    get label() {
      return t('sectionQuick.crm');
    },
    get description() {
      return t('sectionQuick.crmDescription');
    },
  },
  reviews: {
    id: 'reviews',
    get label() {
      return t('sectionQuick.reviews');
    },
    get description() {
      return t('sectionQuick.reviewsDescription');
    },
  },
  passwords: {
    id: 'passwords',
    get label() {
      return t('sectionQuick.passwords');
    },
    get description() {
      return t('sectionQuick.passwordsDescription');
    },
  },
};

export const SECTION_QUICK_TILES: Record<SectionQuickId, QuickActionTile[]> = {
  tasks: [
    {
      id: 'tasks-create',
      get title() {
        return t('sectionQuick.tasksCreate');
      },
      get description() {
        return t('sectionQuick.tasksCreateDescription');
      },
      icon: 'plus-circle',
      tone: 'accent',
      actionKey: 'new-task',
    },
    {
      id: 'tasks-my-today',
      get title() {
        return t('sectionQuick.tasksMyToday');
      },
      get description() {
        return t('sectionQuick.tasksMyTodayDescription');
      },
      icon: 'list-checks',
      tone: 'success',
      actionKey: 'filter-today',
    },
    {
      id: 'tasks-overdue',
      get title() {
        return t('sectionQuick.tasksOverdue');
      },
      get description() {
        return t('sectionQuick.tasksOverdueDescription');
      },
      icon: 'warning-circle',
      tone: 'failure',
      actionKey: 'filter-overdue',
    },
    {
      id: 'tasks-board',
      get title() {
        return t('sectionQuick.tasksBoard');
      },
      get description() {
        return t('sectionQuick.tasksBoardDescription');
      },
      icon: 'kanban',
      tone: 'neutral',
      actionKey: 'view-board',
    },
  ],
  mail: [
    {
      id: 'mail-compose',
      get title() {
        return t('mailView.quickCompose');
      },
      get description() {
        return t('mailView.quickComposeDescription');
      },
      icon: 'note-pencil',
      tone: 'accent',
      actionKey: 'compose',
    },
    {
      id: 'mail-unread',
      get title() {
        return t('mailView.quickUnread');
      },
      get description() {
        return t('mailView.quickUnreadDescription');
      },
      icon: 'list-checks',
      tone: 'success',
      actionKey: 'filter-unread',
    },
    {
      id: 'mail-favorites',
      get title() {
        return t('mailView.quickFavorites');
      },
      get description() {
        return t('mailView.quickFavoritesDescription');
      },
      icon: 'star',
      tone: 'neutral',
      actionKey: 'open-favorites',
    },
  ],
  agents: [
    {
      id: 'agents-new',
      get title() {
        return t('sectionQuick.agentsNew');
      },
      get description() {
        return t('sectionQuick.agentsNewDescription');
      },
      icon: 'robot',
      tone: 'accent',
      actionKey: 'new-agent',
    },
    {
      id: 'agents-prompts',
      get title() {
        return t('sectionQuick.agentsPrompts');
      },
      get description() {
        return t('sectionQuick.agentsPromptsDescription');
      },
      icon: 'book-open',
      tone: 'warning',
      actionKey: 'open-prompts',
    },
    {
      id: 'agents-logs',
      get title() {
        return t('sectionQuick.agentsLogs');
      },
      get description() {
        return t('sectionQuick.agentsLogsDescription');
      },
      icon: 'pulse',
      tone: 'neutral',
      actionKey: 'open-logs',
    },
  ],
  crm: [
    {
      id: 'crm-pipeline',
      get title() {
        return t('sectionQuick.crmPipeline');
      },
      get description() {
        return t('sectionQuick.crmPipelineDescription');
      },
      icon: 'kanban',
      tone: 'success',
      actionKey: 'open-pipeline',
    },
  ],
  reviews: [
    {
      id: 'reviews-open-prs',
      get title() {
        return t('sectionQuick.reviewsOpenPrs');
      },
      get description() {
        return t('sectionQuick.reviewsOpenPrsDescription');
      },
      icon: 'git-pull-request',
      tone: 'accent',
      actionKey: 'filter-pending',
    },
    {
      id: 'reviews-mine',
      get title() {
        return t('sectionQuick.reviewsMine');
      },
      get description() {
        return t('sectionQuick.reviewsMineDescription');
      },
      icon: 'git-branch',
      tone: 'success',
      actionKey: 'filter-mine',
    },
  ],
  passwords: [
    {
      id: 'passwords-new',
      get title() {
        return t('sectionQuick.passwordsNew');
      },
      get description() {
        return t('sectionQuick.passwordsNewDescription');
      },
      icon: 'lock-key',
      tone: 'accent',
      actionKey: 'new-secret',
    },
    {
      id: 'passwords-shared',
      get title() {
        return t('sectionQuick.passwordsShared');
      },
      get description() {
        return t('sectionQuick.passwordsSharedDescription');
      },
      icon: 'users',
      tone: 'neutral',
      actionKey: 'filter-shared',
    },
  ],
};

export function getDefaultTileIds(sectionId: SectionQuickId): string[] {
  return SECTION_QUICK_TILES[sectionId]
    .filter((tile) => tile.defaultEnabled !== false)
    .map((tile) => tile.id);
}

export function getAllTilesForSection(
  sectionId: SectionQuickId
): QuickActionTile[] {
  return SECTION_QUICK_TILES[sectionId];
}
