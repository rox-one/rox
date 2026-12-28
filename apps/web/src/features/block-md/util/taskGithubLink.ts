import type { TaskTeamAccess } from '@queries/storage/document-metadata';

/**
 * Whether a GitHub connection made for a team skips a task: it links only
 * tasks numbered in the team or that the team can edit.
 */
export function teamGithubSkipsTask(
  access: TaskTeamAccess,
  teamId: string
): boolean {
  return (
    access.numberedInTeam !== teamId &&
    access.accessLevel !== 'edit' &&
    access.accessLevel !== 'owner'
  );
}
