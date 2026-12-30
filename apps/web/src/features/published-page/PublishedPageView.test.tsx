/** @vitest-environment jsdom */
import {
  interfaceLanguageReady,
  Language,
  setInterfaceLanguage,
} from '@app/lib/i18n';
import { cleanup, render, screen, waitFor } from '@solidjs/testing-library';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PublishedPageView,
  resolvePublishedLocation,
} from './PublishedPageView';

describe('resolvePublishedLocation', () => {
  it('resolves Rox profile and page routes on /p/ and /@handle/', () => {
    expect(
      resolvePublishedLocation({
        hostname: 'app.rox.one',
        pathname: '/p/alice',
      })
    ).toEqual({ kind: 'rox_profile', handle: 'alice' });

    expect(
      resolvePublishedLocation({
        hostname: 'app.rox.one',
        pathname: '/p/alice/my-note',
      })
    ).toEqual({ kind: 'rox_page', handle: 'alice', slug: 'my-note' });

    expect(
      resolvePublishedLocation({
        hostname: 'rox.one',
        pathname: '/@alice/roadmap',
      })
    ).toEqual({ kind: 'rox_page', handle: 'alice', slug: 'roadmap' });
  });

  it('resolves verified custom domain root and slug paths', () => {
    expect(
      resolvePublishedLocation({ hostname: 'notes.example.com', pathname: '/' })
    ).toEqual({ kind: 'custom_domain_root', hostname: 'notes.example.com' });

    expect(
      resolvePublishedLocation({
        hostname: 'notes.example.com',
        pathname: '/guide',
      })
    ).toEqual({
      kind: 'custom_domain_page',
      hostname: 'notes.example.com',
      slug: 'guide',
    });
  });
});

describe('PublishedPageView', () => {
  const fetchSpy = vi.fn<typeof fetch>();

  beforeEach(async () => {
    setInterfaceLanguage(Language.en);
    await interfaceLanguageReady(2000);
    fetchSpy.mockReset();
    vi.stubGlobal('fetch', fetchSpy);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('renders custom title, author handle, and untrusted text safely without executing HTML', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          handle: 'alice',
          displayName: 'Alice Novak',
          avatarUrl: null,
          page: {
            slug: 'security-notes',
            title: 'Security Notes',
            description: 'Safe text snapshot',
            entityKind: 'document',
            contentSnapshot:
              '# Heading\n\n<script>alert("xss")</script>\n\nPlain **bold** [site](https://example.com) [bad](javascript:alert(1)) snake\\_case.\n\n```\nfirst\n\n**second**\n```',
            publishedAt: '2026-12-28T12:00:00Z',
            customDomainHostname: 'notes.alice.example',
          },
        }),
        { status: 200 }
      )
    );

    render(() => <PublishedPageView handle="alice" slug="security-notes" />);

    expect(await screen.findByText('Security Notes')).toBeTruthy();
    expect(screen.getByText('@alice')).toBeTruthy();
    expect(screen.getByText('Heading')).toBeTruthy();
    expect(screen.getByText('<script>alert("xss")</script>')).toBeTruthy();
    expect(document.querySelector('script')).toBeNull();
    expect(screen.getByText('bold').tagName).toBe('STRONG');
    expect(screen.getByText('site').getAttribute('href')).toBe(
      'https://example.com'
    );
    expect(document.body.textContent).toContain('snake_case');
    expect(document.querySelector('pre')?.textContent).toBe(
      'first\n\n**second**\n'
    );
    expect(document.querySelector('a[href^="javascript"]')).toBeNull();
  });

  it('renders localized 404 copy in Russian when the page is unpublished or missing', async () => {
    setInterfaceLanguage(Language.ru);
    await interfaceLanguageReady(2000);
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'not_found' }), { status: 404 })
    );

    render(() => <PublishedPageView handle="alice" slug="gone" />);

    await waitFor(() => {
      expect(screen.getByText('Страница не найдена')).toBeTruthy();
    });
  });
});
