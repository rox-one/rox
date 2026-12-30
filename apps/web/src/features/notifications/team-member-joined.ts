import { t } from '@app/lib/i18n';
import { roxIdToEmail, tryRoxId } from '@core/user/roxId';
import { isPlaceholderAddress } from '@core/user/shown-email';
import { match } from 'ts-pattern';
import type { UnifiedNotification } from './types';

type TeamMemberJoinedContent = Extract<
  UnifiedNotification['notification_metadata'],
  { tag: 'team_member_joined' }
>['content'];

export function joinedTeamId(notification: UnifiedNotification) {
  const metadata = notification.notification_metadata;
  if (
    metadata.tag === 'team_member_joined' &&
    notification.notification_event_type === 'team_member_joined' &&
    notification.entity_type === 'team' &&
    notification.entity_id === metadata.content.teamId
  ) {
    return metadata.content.teamId;
  }
}

export type ResolveMemberEmail = (memberId: string) => string | undefined;

export function joinedMemberName(
  content: TeamMemberJoinedContent,
  resolveMemberEmail?: ResolveMemberEmail
) {
  const memberName = content.memberName?.trim();
  if (memberName) return memberName;
  const id = tryRoxId(content.memberId);
  return (
    (id &&
      // An agent without a name goes by its mailbox, once it has one; a person
      // by the start of the address they sign in with, never by all of it.
      (isPlaceholderAddress(roxIdToEmail(id))
        ? resolveMemberEmail?.(id)
        : roxIdToEmail(id).split('@')[0])) ||
    t('notificationsInbox.unknownTeamMember')
  );
}

export function teamJoinMethod(content: TeamMemberJoinedContent) {
  return match(content.joinMethod)
    .with('inviteAccepted', () => t('notificationsInbox.joinedByInvitation'))
    .with('domainAutoJoin', () => t('notificationsInbox.joinedByDomain'))
    .with('inviteLink', () => t('notificationsInbox.joinedByInviteLink'))
    .with('teamAgent', () => t('notificationsInbox.joinedAsTeamAgent'))
    .exhaustive(() => undefined);
}
