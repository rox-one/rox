import { createGithubConnect } from '@app/features/reviews-view/primitives/create-github-connect';
import { GITHUB_APP_INSTALL_URL } from '@app/features/settings/GitHub';
import { useSettingsState } from '@core/constant/SettingsState';
import { fireAndForget } from '@core/util/fireAndForget';
import { createSignal } from 'solid-js';
import { GithubSteps } from '../components/github-steps';
import type { WorkConnection } from '../core/work';
import { ConnectionPage } from './connection-page';

/** Connects GitHub: the account, then the repositories. */
export function GithubConnectView(props: {
  connection: WorkConnection;
  onBack: () => void;
}) {
  const { openSettings } = useSettingsState();
  const connectGithub = createGithubConnect();
  const [pending, setPending] = createSignal(false);
  const signIn = async () => {
    setPending(true);
    await connectGithub(props.connection.state === 'attention');
    setPending(false);
  };
  return (
    <ConnectionPage id="github" onBack={props.onBack}>
      <GithubSteps
        connection={props.connection}
        installUrl={GITHUB_APP_INSTALL_URL}
        pending={pending()}
        onSignIn={() => fireAndForget(signIn(), 'github-connect')}
        onManage={() => openSettings('GitHub')}
      />
    </ConnectionPage>
  );
}
