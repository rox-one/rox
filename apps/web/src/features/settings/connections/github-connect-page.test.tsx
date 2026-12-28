/** @vitest-environment jsdom */
import { DEFAULT_LANGUAGE, setInterfaceLanguage } from '@app/lib/i18n';
import type * as AuthorizeGithub from '@core/auth/authorize-github';
import type * as Platform from '@core/util/platform';
import { ThrownResultError } from '@core/util/result';
import type { TooManyPendingLinksError } from '@service-auth/pending-links-refusal';
import { cleanup, render, screen } from '@solidjs/testing-library';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { GithubConnectPage } from './github-connect-page';

const mocks = vi.hoisted(() => ({
  status: vi.fn(),
  link: vi.fn(),
  navigate: vi.fn(),
  desktop: false,
}));

vi.mock('@queries/auth/github-link', () => ({
  readGithubLinkStatus: mocks.status,
  useGithubLinkStatusQuery: () => ({ isSuccess: false }),
}));
vi.mock('@core/auth/authorize-github', async (importOriginal) => {
  const actual = await importOriginal<typeof AuthorizeGithub>();
  return {
    ...actual,
    linkGithubAccount: mocks.link,
  };
});
vi.mock('@core/util/platform', async (importOriginal) => ({
  ...(await importOriginal<typeof Platform>()),
  isDesktopPlatform: () => mocks.desktop,
}));
vi.mock('@core/mobile/isNativeMobilePlatform', () => ({
  isNativeMobilePlatform: () => false,
}));
vi.mock('@solidjs/router', () => ({ useNavigate: () => mocks.navigate }));

beforeAll(() => {
  setInterfaceLanguage('en');
});
afterAll(() => {
  setInterfaceLanguage(DEFAULT_LANGUAGE);
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.desktop = false;
  sessionStorage.clear();
  mocks.link.mockResolvedValue(false);
});
afterEach(cleanup);

describe('the GitHub connect page', () => {
  it('starts the account link when the account is not linked', async () => {
    mocks.status.mockResolvedValue('unlinked');
    render(() => <GithubConnectPage />);
    await vi.waitFor(() => expect(mocks.link).toHaveBeenCalledOnce());
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it('relinks an account whose token stopped working', async () => {
    mocks.status.mockResolvedValue('reauthentication_required');
    render(() => <GithubConnectPage />);
    await vi.waitFor(() => expect(mocks.link).toHaveBeenCalledOnce());
  });

  it('returns to Integrations once the account is linked', async () => {
    mocks.status.mockResolvedValue('linked');
    render(() => <GithubConnectPage />);
    await vi.waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith('/settings/connections', {
        replace: true,
      })
    );
    expect(mocks.link).not.toHaveBeenCalled();
  });

  it('offers a retry, never a loop, after GitHub returns without a link', async () => {
    mocks.status.mockResolvedValue('unlinked');
    sessionStorage.setItem('github-connect-started', '1');
    render(() => <GithubConnectPage />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(mocks.link).not.toHaveBeenCalled();
  });

  it('waits for the system browser in the desktop app', async () => {
    mocks.desktop = true;
    mocks.status.mockResolvedValue('unlinked');
    render(() => <GithubConnectPage />);
    expect(
      await screen.findByText('Finish connecting GitHub in your browser.')
    ).toBeTruthy();
  });

  it('surfaces a 429 pending-links refusal distinctly', async () => {
    mocks.status.mockResolvedValue('unlinked');
    const retryAt = new Date(Date.now() + 60 * 60 * 1000);
    mocks.link.mockRejectedValue(
      new ThrownResultError([
        {
          code: 'TOO_MANY_PENDING_LINKS',
          message: 'too many in progress links',
          retryAt,
        } as TooManyPendingLinksError,
      ])
    );
    render(() => <GithubConnectPage />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(
      'Too many connection attempts are already in progress.'
    );
    expect(alert.textContent).toContain('Try again at');
  });

  it('surfaces a missing GitHub IdP configuration distinctly', async () => {
    mocks.status.mockResolvedValue('unlinked');
    mocks.link.mockRejectedValue(
      new ThrownResultError([
        {
          code: 'GITHUB_NOT_CONFIGURED',
          message: 'identity provider not found',
        },
      ])
    );
    render(() => <GithubConnectPage />);
    expect(
      await screen.findByText(
        'GitHub connection isn’t configured for this workspace yet.'
      )
    ).toBeTruthy();
  });

  it('surfaces an upstream outage distinctly', async () => {
    mocks.status.mockResolvedValue('unlinked');
    mocks.link.mockRejectedValue(
      new ThrownResultError([
        {
          code: 'GITHUB_UNAVAILABLE',
          message: 'The sign-in service is temporarily unavailable.',
        },
      ])
    );
    render(() => <GithubConnectPage />);
    expect(
      await screen.findByText(
        'GitHub connection is temporarily unavailable. Try again shortly.'
      )
    ).toBeTruthy();
  });
});
