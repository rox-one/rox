import { expect, it } from 'vitest';
import { deviceLinkCode, deviceLinkUrl } from './device-link';

it('carries the code after the hash, where no server sees it', () => {
  const url = new URL(deviceLinkUrl('https://app.example.com', 'aB3'));
  expect(url.pathname + url.search).toBe('/app/link-device');
  expect(deviceLinkCode(url.hash)).toBe('aB3');
});

it('finds no code in an address without one', () => {
  expect(deviceLinkCode('')).toBeUndefined();
  expect(deviceLinkCode('#')).toBeUndefined();
  expect(deviceLinkCode('#%')).toBeUndefined();
});
