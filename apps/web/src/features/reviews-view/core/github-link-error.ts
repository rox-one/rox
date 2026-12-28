import { thrownResultErrorHasCode } from '@core/util/result';
import type { GithubLinkStatus } from '@queries/auth/github-link';

/** The link status an error reveals before the status read catches up. */
export function githubLinkStatusOf(
  error: unknown
): GithubLinkStatus | undefined {
  if (thrownResultErrorHasCode(error, 'REAUTHENTICATION_REQUIRED'))
    return 'reauthentication_required';
  if (thrownResultErrorHasCode(error, 'NOT_FOUND')) return 'unlinked';
  return undefined;
}
