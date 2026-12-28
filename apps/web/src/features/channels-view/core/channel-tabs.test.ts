import { describe, expect, it } from 'vitest';
import { isSafeExternalUrl, pinTargetId, readPinDraft } from './channel-tabs';

const ID = '019b1f6e-8d3c-7c11-9a55-0c8f4be1a2d3';

describe('isSafeExternalUrl', () => {
  it('allows only http and https URLs without whitespace', () => {
    expect(isSafeExternalUrl('https://example.com/docs')).toBe(true);
    expect(isSafeExternalUrl('http://localhost:3000/board')).toBe(true);
    expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeExternalUrl('data:text/html,hi')).toBe(false);
    expect(isSafeExternalUrl('ftp://example.com')).toBe(false);
    expect(isSafeExternalUrl('')).toBe(false);
  });
});

describe('pinTargetId', () => {
  it('reads the ID alone or from an app link', () => {
    const link = `${window.location.origin}/app/md/${ID}?comment=1`;
    expect(pinTargetId(` ${ID} `)).toBe(ID);
    expect(pinTargetId(link)).toBe(ID);
  });

  it('refuses other text and links to other sites', () => {
    expect(pinTargetId('my plan')).toBeUndefined();
    expect(pinTargetId(`https://example.com/app/md/${ID}`)).toBeUndefined();
  });
});

describe('readPinDraft', () => {
  it('names the field that keeps something from being pinned', () => {
    expect(
      readPinDraft('external_link', { title: 'Wiki', target: 'wiki' })
    ).toEqual({ invalid: 'target' });
    expect(readPinDraft('document', { title: ' ', target: ID })).toEqual({
      invalid: 'title',
    });
  });

  it('pins a document by its ID and a link by its address', () => {
    expect(readPinDraft('document', { title: ' Plan ', target: ID })).toEqual({
      pin: { kind: 'document', title: 'Plan', targetEntityId: ID },
    });
    expect(
      readPinDraft('external_link', {
        title: 'Wiki',
        target: ' https://example.com ',
      })
    ).toEqual({
      pin: {
        kind: 'external_link',
        title: 'Wiki',
        targetUrl: 'https://example.com',
      },
    });
  });
});
