import { cleanup, fireEvent, screen, waitFor } from '@solidjs/testing-library';
import { afterEach, expect, it } from 'vitest';
import type { DesktopSignInPage } from '../core/desktop-sign-in';
import type { FakeAuthWorld } from '../tests/fake-auth-context';
import { renderWithFakeAuth } from '../tests/render';
import { DesktopSignInView } from './desktop-sign-in-view';

afterEach(cleanup);

const request = {
  challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
  state: 'state-of-this-launch',
  port: 49152,
};
const member = {
  id: 'macro|member@example.com',
  email: 'member@example.com',
  tutorialComplete: true,
  isAgent: false,
};

function setup(
  options: {
    page?: DesktopSignInPage;
    framed?: boolean;
    user?: FakeAuthWorld['user'];
  } = {}
) {
  const left: string[] = [];
  const { fake } = renderWithFakeAuth(
    () => (
      <DesktopSignInView
        page={options.page ?? { t: 'request', request }}
        framed={options.framed ?? false}
        leave={(url) => left.push(url)}
        pending={() => <p>pending</p>}
        signedOut={() => <p>signed out</p>}
      />
    ),
    { user: options.user === undefined ? member : options.user }
  );
  return { fake, left };
}
const press = () =>
  fireEvent.click(screen.getByRole('button', { name: /member@example\.com/ }));

it('hands the account to the app on this computer after one press', async () => {
  const { fake, left } = setup();
  expect(fake.calls()).toEqual([]);

  press();

  await waitFor(() =>
    expect(left).toEqual([
      'http://127.0.0.1:49152/callback?code=desktop-code&state=state-of-this-launch',
    ])
  );
  expect(fake.calls()).toEqual([`authorizeDesktop:${request.challenge}`]);
});

it('stays on the page when the service refuses', async () => {
  const { fake, left } = setup();
  fake.context.authorizeDesktopSignIn = async () => undefined;

  press();

  await screen.findByRole('alert');
  expect(left).toEqual([]);
});

it('asks a signed-out visitor to sign in first', () => {
  const { left } = setup({ user: null });

  screen.getByText('signed out');
  expect(left).toEqual([]);
});

it.each([
  ['shown inside another site', { framed: true }],
  ['opened by a malformed link', { page: { t: 'invalid' } as const }],
  ['returned to by the app', { page: { t: 'done' } as const }],
])('offers no button when %s', (_name, options) => {
  setup(options);

  expect(screen.queryByRole('button')).toBeNull();
});
