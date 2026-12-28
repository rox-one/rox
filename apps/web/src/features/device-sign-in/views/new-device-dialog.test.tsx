import { t } from '@app/lib/i18n';
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library';
import { afterEach, expect, it, vi } from 'vitest';
import { NewDeviceDialog } from './new-device-dialog';

afterEach(cleanup);

const phone = {
  id: 'r1',
  matchCode: '4821',
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
};

function setup(result: 'done' | 'gone' | 'failed' = 'done') {
  const answer = vi.fn(async () => result);
  const onAnswered = vi.fn();
  render(() => (
    <NewDeviceDialog
      devices={[phone]}
      source={{ answer }}
      onAnswered={onAnswered}
    />
  ));
  return { answer, onAnswered };
}
const press = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));

it('names the device and its number, and approves it on a press', async () => {
  const { answer, onAnswered } = setup();
  expect(screen.getByText(/iPhone/)).toBeTruthy();
  expect(screen.getByText('4821')).toBeTruthy();
  expect(answer).not.toHaveBeenCalled();
  press(t('deviceSignIn.approve'));
  await vi.waitFor(() => expect(onAnswered).toHaveBeenCalledWith('approved'));
  expect(answer).toHaveBeenCalledWith('r1', 'approve');
});

it('declines, and tells when an answer did not arrive', async () => {
  const { answer, onAnswered } = setup('failed');
  press(t('deviceSignIn.decline'));
  await screen.findByRole('alert');
  expect(answer).toHaveBeenCalledWith('r1', 'decline');
  expect(onAnswered).not.toHaveBeenCalled();
});

it('opens without a focused answer, so a key typed elsewhere presses nothing', async () => {
  const { answer } = setup();
  const dialog = screen.getByRole('dialog');
  await vi.waitFor(() => expect(document.activeElement).toBe(dialog));
  expect(answer).not.toHaveBeenCalled();
});
