import { render, screen } from '@solidjs/testing-library';
import { afterEach, expect, it, vi } from 'vitest';
import { ThisDeviceCode } from './this-device-code';

afterEach(() => vi.restoreAllMocks());

it('names this device beside the number', () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
  );
  render(() => <ThisDeviceCode value="4821" />);
  expect(screen.getByText(/Safari/)).toBeTruthy();
  expect(screen.getByText('4821')).toBeTruthy();
});
