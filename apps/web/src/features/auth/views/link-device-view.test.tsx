import type { NewDeviceStatus } from '@app/features/device-sign-in/context/device-sign-in-source';
import { t } from '@app/lib/i18n';
import { cleanup, fireEvent, screen, waitFor } from '@solidjs/testing-library';
import { afterEach, expect, it, vi } from 'vitest';
import type { FakeAuthWorld } from '../tests/fake-auth-context';
import { renderWithFakeAuth } from '../tests/render';
import { LinkDeviceView } from './link-device-view';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const member = {
  id: 'macro|member@example.com',
  email: 'member@example.com',
  tutorialComplete: true,
  isAgent: false,
};

function setup(
  options: {
    code?: string;
    known?: boolean;
    user?: FakeAuthWorld['user'];
    passkeys?: boolean;
  } = {}
) {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  let status: NewDeviceStatus = 'waiting';
  const onOpenApp = vi.fn();
  const { fake } = renderWithFakeAuth(
    () => (
      <LinkDeviceView
        code={options.code ?? 'one-time'}
        pending={() => <p>pending</p>}
        onOpenApp={onOpenApp}
      />
    ),
    { user: options.user ?? null },
    {
      approval: { matchCode: '4821', status: () => status },
      ...(options.known !== false && {
        scannedAccount: { name: '@member', email: 'member@example.com' },
      }),
      ...(options.passkeys && { passkeyOwner: 'member@example.com' }),
    }
  );
  return {
    fake,
    onOpenApp,
    answer: (next: NewDeviceStatus) => {
      status = next;
      return vi.advanceTimersByTimeAsync(2000);
    },
  };
}
const press = async (name: string) =>
  fireEvent.click(await screen.findByRole('button', { name }));

it('names the account, waits for the other device, then signs in', async () => {
  const { fake, answer, onOpenApp } = setup();
  await screen.findByText(/@member/);
  // Opening the link alone must not spend the code or ask anybody.
  expect(fake.calls()).toEqual([]);

  await press(t('deviceSignIn.joinAction'));
  await screen.findByText('4821');
  await answer('waiting');
  expect(fake.world.user).toBeNull();

  await answer('signed-in');
  await screen.findByText(t('deviceSignIn.joinedTitle'));
  await waitFor(() => expect(fake.world.user?.email).toBe(member.email));
  await press(t('deviceSignIn.joinedOpen'));
  expect(onOpenApp).toHaveBeenCalledOnce();
});

it('offers a passkey for this device after it is connected', async () => {
  const { fake, answer, onOpenApp } = setup({ passkeys: true });
  await press(t('deviceSignIn.joinAction'));
  await screen.findByText('4821');
  await answer('signed-in');
  await press(t('deviceSignIn.joinedAddPasskey'));
  await waitFor(() => expect(onOpenApp).toHaveBeenCalledOnce());
  expect(fake.world.passkeys[member.email]).toBeTruthy();
});

it('says when the other device declined', async () => {
  const { fake, answer } = setup();
  await press(t('deviceSignIn.joinAction'));
  await screen.findByText('4821');
  await answer('declined');
  await screen.findByText(t('deviceSignIn.joinDeclinedTitle'));
  expect(fake.calls()).not.toContain('completeLogin');
});

it('says when the code is no longer valid', async () => {
  setup({ known: false });
  await screen.findByText(t('deviceSignIn.joinGoneTitle'));
});

it('leaves a signed-in device in its own account', async () => {
  const { fake } = setup({ user: member });
  await screen.findByText(t('deviceSignIn.alreadyTitle'));
  expect(
    screen.queryByRole('button', { name: t('deviceSignIn.joinAction') })
  ).toBeNull();
  expect(fake.calls()).toEqual([]);
});
