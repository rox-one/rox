import { t } from '@app/lib/i18n';
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ComputerSteps } from './computer-steps';
import { ConnectionCard } from './connection-card';
import { GithubSteps } from './github-steps';
import { GitlabSteps } from './gitlab-steps';

afterEach(cleanup);

describe('ConnectionCard', () => {
  it('says what to do about a refused token, and opens as a whole', () => {
    const onOpen = vi.fn();
    render(() => (
      <ConnectionCard
        connection={{
          id: 'gitlab',
          state: 'attention',
          reason: 'token_refused',
          account: 'octo',
        }}
        onOpen={onOpen}
      />
    ));
    const card = screen.getByRole('button', { name: /GitLab/ });
    expect(card.textContent).toContain(t('workConnections.statusTokenRefused'));
    expect(card.textContent).toContain('@octo');
    fireEvent.click(card);
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it('points at the missing repositories of a connected GitHub', () => {
    render(() => (
      <ConnectionCard
        connection={{ id: 'github', state: 'connected', units: 0 }}
        onOpen={vi.fn()}
      />
    ));
    expect(
      screen.getByText(t('workConnections.statusChooseRepositories'), {
        exact: false,
      })
    ).toBeTruthy();
  });
});

describe('GitlabSteps', () => {
  const connectButton = () =>
    screen.getByRole<HTMLButtonElement>('button', {
      name: t('workConnections.gitlabConnect'),
    });

  it('connects with the trimmed token once there is one', () => {
    const onConnect = vi.fn();
    render(() => <GitlabSteps pending={false} onConnect={onConnect} />);
    expect(connectButton().disabled).toBe(true);
    fireEvent.input(screen.getByLabelText(t('workConnections.gitlabToken')), {
      target: { value: ' glpat-example ' },
    });
    fireEvent.click(connectButton());
    expect(onConnect).toHaveBeenCalledWith({
      host: 'gitlab.com',
      token: 'glpat-example',
    });
  });

  it('offers no link or connection for an address it cannot use', () => {
    render(() => <GitlabSteps pending={false} onConnect={vi.fn()} />);
    fireEvent.input(screen.getByLabelText(t('workConnections.gitlabHost')), {
      target: { value: 'http://' },
    });
    expect(
      screen.getByText(t('workConnections.gitlabHostInvalid'))
    ).toBeTruthy();
    expect(connectButton().disabled).toBe(true);
  });

  it('announces why GitLab refused', () => {
    render(() => (
      <GitlabSteps pending={false} error="Refused" onConnect={vi.fn()} />
    ));
    expect(screen.getByRole('alert').textContent).toBe('Refused');
  });
});

describe('ComputerSteps', () => {
  it('offers the link first and the list once a computer is linked', () => {
    const steps = (computers: number | undefined) => (
      <ComputerSteps
        agent="codex"
        computers={computers}
        onLink={vi.fn()}
        onManage={vi.fn()}
      />
    );
    const first = render(() => steps(undefined));
    expect(screen.getByText('/prompts:macro-rc')).toBeTruthy();
    expect(screen.queryByText(t('workConnections.manageComputers'))).toBeNull();
    first.unmount();
    render(() => steps(2));
    expect(screen.getByText(t('workConnections.manageComputers'))).toBeTruthy();
  });
});

describe('GithubSteps', () => {
  it('asks for repositories only after the account is linked', () => {
    const steps = (state: 'connected' | 'not_connected') => (
      <GithubSteps
        connection={{ id: 'github', state }}
        installUrl="https://github.com/apps/example"
        pending={false}
        onSignIn={vi.fn()}
        onManage={vi.fn()}
      />
    );
    const first = render(() => steps('not_connected'));
    expect(screen.getByText(t('workConnections.githubSignIn'))).toBeTruthy();
    expect(screen.queryByText(t('workConnections.githubChoose'))).toBeNull();
    first.unmount();
    render(() => steps('connected'));
    expect(screen.getByText(t('workConnections.githubChoose'))).toBeTruthy();
  });
});
