import { SERVER_HOSTS } from '@core/constant/servers';
import { describe, expect, it } from 'vitest';
import { isExternalMedia, mediaHost } from './externalMedia';

const FILES = `${SERVER_HOSTS['static-file']}/file`;

describe('isExternalMedia', () => {
  it.each([
    [
      'an uploaded file by address',
      { srcType: 'url', url: `${FILES}/0b7d-4a` },
    ],
    ['a resized upload', { srcType: 'url', url: `${FILES}/0b7d-4a?size=320` }],
    ['an upload by id', { srcType: 'sfs', url: 'x', id: '0b7d-4a' }],
    ['a stored document', { srcType: 'dss', url: 'x', id: '0b7d-4a' }],
    ['inline data', { srcType: 'url', url: 'data:image/png;base64,AA' }],
    ['a local preview', { srcType: 'local', url: 'blob:http://x/1' }],
  ])('shows %s at once', (_name, media) => {
    expect(isExternalMedia(media)).toBe(false);
  });

  it.each([
    ['another site', { srcType: 'url', url: 'https://a.example/a.png' }],
    ['a site without a scheme', { srcType: 'url', url: '//a.example/a.png' }],
    ['a local image on a site', { srcType: 'local', url: 'https://a.example' }],
    [
      'an id that is a path',
      { srcType: 'sfs', url: 'x', id: '../../proxy?u=x' },
    ],
    ['a missing id', { srcType: 'dss', url: 'x' }],
    [
      'another route on the file host',
      { srcType: 'url', url: `${FILES}/../../proxy?url=x` },
    ],
    [
      'an encoded route on the file host',
      { srcType: 'url', url: `${FILES}/..%2f..%2fproxy?url=x` },
    ],
    ['extra query on a file', { srcType: 'url', url: `${FILES}/0b7d?q=text` }],
  ])('waits for %s', (_name, media) => {
    expect(isExternalMedia(media)).toBe(true);
  });
});

it('names the host, or the address when it has none', () => {
  expect(mediaHost('https://a.example:8443/x?q=1')).toBe('a.example:8443');
  expect(mediaHost('x/y.png')).toBe('x/y.png');
});
