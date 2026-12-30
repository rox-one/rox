import { t } from '@app/lib/i18n';
import type { ItemType } from '@service-storage/client';
import type { AccessLevel } from '@service-storage/generated/schemas/accessLevel';
import type { LinkShare } from '@service-storage/generated/schemas/linkShare';
import type { UpdateSharePermissionRequestV2 } from '@service-storage/generated/schemas/updateSharePermissionRequestV2';
import { match } from 'ts-pattern';

export const NO_LINK_SHARE = 'NONE' as const;

export type ShareItemType =
  | ItemType
  | 'initiative'
  | 'crm_pipeline'
  | 'external_chat';

const TEAM_SHAREABLE_ITEM_TYPES: ReadonlySet<ShareItemType> =
  new Set<ShareItemType>([
    'document',
    'chat',
    'call',
    'project',
    'agent_session',
    'initiative',
    'crm_pipeline',
    'database',
    'external_chat',
  ]);

export function isTeamShareSupportedForItem(itemType: ShareItemType): boolean {
  return TEAM_SHAREABLE_ITEM_TYPES.has(itemType);
}

/**
 * Human noun for copy such as "Share this chat with the owner's team." or a
 * mention card's "You don't have access to this event".
 */
export function getShareItemNoun(itemType: ShareItemType): string {
  return match(itemType)
    .with('email', () => t('roxAccount.shareNounEmailThread'))
    .with('agent_session', () => t('roxAccount.shareNounAgentSession'))
    .with('project', () => t('roxAccount.shareNounFolder'))
    .with('initiative', () => t('roxAccount.shareNounProject'))
    .with('crm_pipeline', () => t('roxAccount.shareNounPipeline'))
    .with('crm_company', () => t('roxAccount.shareNounCompany'))
    .with('crm_contact', () => t('roxAccount.shareNounContact'))
    .with('calendar_event', () => t('roxAccount.shareNounEvent'))
    .with('channel_message', () => t('roxAccount.shareNounMessage'))
    .with('channel_thread', () => t('roxAccount.shareNounThread'))
    .with('foreign', () => t('roxAccount.shareNounItem'))
    .with('harness', () => t('roxAccount.shareNounMachine'))
    .with('team', () => {
      throw new Error('teams do not support entity link sharing');
    })
    .with('external_chat', () => t('roxAccount.shareNounChat'))
    .with('database_row', () => t('roxAccount.shareNounRecord'))
    .with('document', () => t('roxAccount.shareNounDocument'))
    .with('chat', () => t('roxAccount.shareNounChat'))
    .with('channel', () => t('roxAccount.shareNounChannel'))
    .with('call', () => t('roxAccount.shareNounCall'))
    .with('database', () => t('roxAccount.shareNounDatabase'))
    .with('form', () => t('roxAccount.shareNounForm'))
    .with('routine', () => t('roxAccount.shareNounRoutine'))
    .exhaustive();
}

export type LinkShareScope = LinkShare | typeof NO_LINK_SHARE;

export type LinkSharePayload = Required<
  Pick<UpdateSharePermissionRequestV2, 'linkShare' | 'linkShareAccessLevel'>
>;

export const NO_TEAM_SHARE = 'NONE' as const;

export type TeamShareLevel = Exclude<AccessLevel, 'owner'>;

export type TeamShareScope = TeamShareLevel | typeof NO_TEAM_SHARE;

export type CallTeamShareScope = typeof NO_TEAM_SHARE | 'view';

export type TeamSharePayload = Required<
  Pick<UpdateSharePermissionRequestV2, 'teamShareAccessLevel'>
>;

type LinkShareScopeCopy = {
  label: string;
  title: string;
  description: string;
};

export type ShareStatus = {
  label: string;
  tooltip: string;
};

const LINK_SHARE_SCOPE_COPY: Record<LinkShareScope, LinkShareScopeCopy> = {
  NONE: {
    label: 'Only people with access',
    title: 'Only people with access',
    description: 'The link only works for people who already have access.',
  },
  PUBLIC: {
    label: 'Anyone with the link',
    title: 'Anyone with the link',
    description: 'Anyone with the link can access this item.',
  },
  TEAM: {
    label: 'Team members with the link',
    title: 'Team members with the link',
    description:
      "Members of the owner's team can open this link. Others need to be added separately.",
  },
};

const TEAM_SHARE_COPY: Record<TeamShareScope, string> = {
  NONE: 'No team access',
  view: 'Can view',
  comment: 'Can comment',
  edit: 'Can edit',
};

export const LINK_SHARE_SCOPE_OPTIONS = (
  ['NONE', 'PUBLIC', 'TEAM'] as const
).map((scope) => ({
  value: scope,
  label: LINK_SHARE_SCOPE_COPY[scope].label,
}));

export function getLinkShareScopeOptions(): Array<{
  value: LinkShareScope;
  label: string;
}> {
  return (['NONE', 'PUBLIC', 'TEAM'] as const).map((scope) => ({
    value: scope,
    label: getLinkShareScopeCopy(scope).label,
  }));
}

export const TEAM_SHARE_SCOPE_OPTIONS = (
  ['NONE', 'view', 'comment', 'edit'] as const
).map((scope) => ({
  value: scope,
  label: TEAM_SHARE_COPY[scope],
}));

export const CALL_TEAM_SHARE_SCOPE_OPTIONS = (
  ['NONE', 'view'] as const satisfies readonly CallTeamShareScope[]
).map((scope) => ({
  value: scope,
  label: TEAM_SHARE_COPY[scope],
}));

export function teamShareScopeOptionsForItem(itemType: ShareItemType) {
  const scopes: readonly TeamShareScope[] =
    itemType === 'crm_pipeline'
      ? ['NONE', 'edit']
      : itemType === 'call' || itemType === 'external_chat'
        ? ['NONE', 'view']
        : ['NONE', 'view', 'comment', 'edit'];
  return scopes.map((scope) => ({
    value: scope,
    label: getTeamShareScopeCopy(scope),
  }));
}

export function getLinkShareScope(
  linkShare: LinkShare | null | undefined
): LinkShareScope {
  return linkShare ?? NO_LINK_SHARE;
}

export function buildLinkSharePayload(
  scope: LinkShareScope,
  accessLevel?: AccessLevel | null
): LinkSharePayload {
  if (scope === NO_LINK_SHARE) {
    return {
      linkShare: null,
      linkShareAccessLevel: null,
    };
  }

  return {
    linkShare: scope,
    linkShareAccessLevel: accessLevel ?? 'view',
  };
}

export function buildLinkShareScopePayload(
  currentScope: LinkShareScope,
  nextScope: LinkShareScope,
  currentAccessLevel?: AccessLevel | null
): LinkSharePayload {
  const accessLevel =
    currentScope === NO_LINK_SHARE ? null : currentAccessLevel;
  return buildLinkSharePayload(nextScope, accessLevel);
}

/**
 * The levels the link may grant at `scope`. An item whose public link is
 * view-only (`publicViewOnly`) offers only view on a public link.
 */
export function linkShareLevelsForScope(
  scope: LinkShareScope,
  allowed: readonly AccessLevel[] | undefined,
  publicViewOnly: boolean
): readonly AccessLevel[] | undefined {
  return publicViewOnly && scope === 'PUBLIC' ? ['view'] : allowed;
}

/**
 * Holds a public link to view on an item whose public link is view-only, so
 * switching a team link that grants more to public doesn't carry its level.
 */
export function capPublicLinkLevel(
  payload: LinkSharePayload,
  publicViewOnly: boolean
): LinkSharePayload {
  if (!publicViewOnly || payload.linkShare !== 'PUBLIC') return payload;
  return { ...payload, linkShareAccessLevel: 'view' };
}

export function getLinkShareScopeCopy(
  scope: LinkShareScope
): LinkShareScopeCopy {
  if (scope === 'PUBLIC') {
    return {
      label: t('roxAccount.shareLinkPublicLabel'),
      title: t('roxAccount.shareLinkPublicTitle'),
      description: t('roxAccount.shareLinkPublicDesc'),
    };
  }
  if (scope === 'TEAM') {
    return {
      label: t('roxAccount.shareLinkTeamLabel'),
      title: t('roxAccount.shareLinkTeamTitle'),
      description: t('roxAccount.shareLinkTeamDesc'),
    };
  }
  return {
    label: t('roxAccount.shareLinkNoneLabel'),
    title: t('roxAccount.shareLinkNoneTitle'),
    description: t('roxAccount.shareLinkNoneDesc'),
  };
}

export function getTeamShareScope(
  teamShareAccessLevel: AccessLevel | null | undefined
): TeamShareScope {
  if (
    teamShareAccessLevel === 'view' ||
    teamShareAccessLevel === 'comment' ||
    teamShareAccessLevel === 'edit'
  ) {
    return teamShareAccessLevel;
  }
  return NO_TEAM_SHARE;
}

export function buildTeamSharePayload(scope: TeamShareScope): TeamSharePayload {
  return {
    teamShareAccessLevel: scope === NO_TEAM_SHARE ? null : scope,
  };
}

export function getTeamShareScopeCopy(scope: TeamShareScope): string {
  switch (scope) {
    case 'view':
      return t('roxAccount.shareCanView');
    case 'comment':
      return t('roxAccount.shareCanComment');
    case 'edit':
      return t('roxAccount.shareCanEdit');
    default:
      return t('roxAccount.shareTeamNone');
  }
}

export function getShareStatus(
  linkShare: LinkShare | null | undefined,
  hasExplicitShares: boolean,
  teamShareAccessLevel?: AccessLevel | null
): ShareStatus {
  if (linkShare === 'PUBLIC') {
    return {
      label: t('roxAccount.shareStatusPublic'),
      tooltip: getLinkShareScopeCopy('PUBLIC').description,
    };
  }

  if (linkShare === 'TEAM') {
    return {
      label: t('roxAccount.shareStatusTeam'),
      tooltip: getLinkShareScopeCopy('TEAM').description,
    };
  }

  if (getTeamShareScope(teamShareAccessLevel) !== 'NONE') {
    return {
      label: t('roxAccount.shareStatusTeam'),
      tooltip: t('roxAccount.shareStatusTeamTooltip'),
    };
  }

  if (hasExplicitShares) {
    return {
      label: t('roxAccount.shareStatusShared'),
      tooltip: t('roxAccount.shareStatusSharedTooltip'),
    };
  }

  return {
    label: t('roxAccount.shareStatusJustMe'),
    tooltip: t('roxAccount.shareStatusJustMeTooltip'),
  };
}
