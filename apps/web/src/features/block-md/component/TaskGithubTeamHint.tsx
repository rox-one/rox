import { t } from '@app/lib/i18n';
import { useDocumentShareModal } from '@core/component/TopBar/shareModal';
import { fireAndForget } from '@core/util/fireAndForget';
import GithubIcon from '@icon/mcp-github.svg';
import { useGithubLinkStatusQuery } from '@queries/auth';
import { useTaskTeamAccessQuery } from '@queries/storage/document-metadata';
import { useCurrentTeamQuery } from '@queries/team/teams';
import { Button } from '@ui';
import { type JSX, Show } from 'solid-js';
import { teamGithubSkipsTask } from '../util/taskGithubLink';

/**
 * Tells a task's owner why pull requests of a team's GitHub connection skip
 * the task, and opens Share, where the team gets access.
 */
export function TaskGithubTeamHint(props: { documentId: string }): JSX.Element {
  const documentId = () => props.documentId;
  const githubLink = useGithubLinkStatusQuery();
  const team = useCurrentTeamQuery();
  const isLinkedMember = () =>
    githubLink.isSuccess &&
    githubLink.data.status === 'linked' &&
    team.isSuccess &&
    !!team.data;
  const teamAccess = useTaskTeamAccessQuery(documentId, isLinkedMember);
  const openShare = useDocumentShareModal(
    () => ({ documentId: props.documentId, blockAlias: 'task' }),
    {
      onClose: () => fireAndForget(teamAccess.refetch(), 'task-github-hint'),
    }
  );
  const visible = () =>
    isLinkedMember() &&
    team.isSuccess &&
    !!team.data &&
    teamAccess.isSuccess &&
    teamGithubSkipsTask(teamAccess.data, team.data.team.id);

  return (
    <Show when={visible()}>
      <Button
        variant="outline"
        size="sm"
        class="gap-1.5"
        tooltip={t('entityActions.githubTeamHint')}
        onClick={openShare}
      >
        <GithubIcon class="size-3 shrink-0" aria-hidden="true" />
        {t('entityActions.githubTeamShare')}
      </Button>
    </Show>
  );
}
