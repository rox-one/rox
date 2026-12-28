import { t } from '@app/lib/i18n';
import { SERVER_HOSTS } from '@core/constant/servers';
import { fireAndForget } from '@core/util/fireAndForget';
import type { GithubLinkStatus } from '@queries/auth/github-link';
import type { Accessor } from 'solid-js';
import { createGithubConnect } from './create-github-connect';

/** The GitHub App install page, where orgs and repositories are chosen. */
const GITHUB_APP_INSTALL_URL = `${SERVER_HOSTS['document-storage-service']}/github/install-sync`;

/**
 * The next step to more repositories. The app install callback needs a linked
 * account, so until one exists the step links it, like Settings → GitHub.
 */
export function createConnectRepositories(
  status: Accessor<GithubLinkStatus | 'error' | undefined>
) {
  const authorize = createGithubConnect();
  return {
    label: () => {
      if (status() === 'unlinked') return t('reviewsView.connectGithub');
      if (status() === 'reauthentication_required')
        return t('reviewsView.reconnectGithub');
      return t('reviewsView.connectRepositories');
    },
    run: () => {
      const current = status();
      if (current === 'unlinked' || current === 'reauthentication_required') {
        fireAndForget(
          authorize(current === 'reauthentication_required'),
          'reviews-view.github'
        );
        return;
      }
      window.open(GITHUB_APP_INSTALL_URL, '_blank', 'noopener');
    },
  };
}
