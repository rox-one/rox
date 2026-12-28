import type { AccessLevel } from '@service-storage/generated/schemas/accessLevel';

/**
 * Whether a GitHub connection made for a team skips a task: it links only
 * tasks the team can edit.
 */
export function teamGithubSkipsTask(teamAccess: AccessLevel | null): boolean {
  return teamAccess !== 'edit' && teamAccess !== 'owner';
}
