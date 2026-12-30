import { cleanup, render, screen } from '@solidjs/testing-library';
import { afterEach, describe, expect, it } from 'vitest';
import { documentationComponents, extractDocSlug } from './DocumentationContent';

afterEach(cleanup);

describe('extractDocSlug', () => {
  it('extracts slugs from internal doc paths and strips query/hash/trailing slash', () => {
    expect(extractDocSlug('/product/calls')).toBe('product/calls');
    expect(extractDocSlug('/docs/product/calls#transcript?from=guide')).toBe(
      'product/calls'
    );
    expect(extractDocSlug('/AI/mcp/overview/')).toBe('AI/mcp/overview');
    expect(extractDocSlug('/getting-started/quickstart?tab=mac')).toBe(
      'getting-started/quickstart'
    );
  });

  it('ignores external, protocol-relative, asset, download, and app paths', () => {
    for (const href of [
      undefined,
      '',
      '#section',
      'https://rox.one/docs/product/calls',
      `//example.com/product/calls`,
      `${'/images/'}preview.png`,
      `${'/docs-assets/images/'}preview.png`,
      `${'/video/tutorials/'}calls.mp4`,
      '/download/mac',
      '/app/signup',
      '/',
      '/docs/',
    ]) {
      expect(extractDocSlug(href)).toBeUndefined();
    }
  });
});

describe('DocAnchor', () => {
  const Anchor = documentationComponents.a;

  it('adds an inline decorative surface icon for known doc pages', () => {
    render(() => <Anchor href="/docs/product/calls#sharing">Звонки</Anchor>);
    const link = screen.getByRole('link', { name: 'Звонки' });
    expect(link.classList.contains('doc-surface-link')).toBe(true);
    const icon = link.querySelector('svg.docs-icon');
    expect(icon).not.toBeNull();
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(link.querySelector('span')?.textContent).toBe('Звонки');
  });

  it('does not add an icon for non-doc or external links', () => {
    render(() => (
      <>
        <Anchor href="/download/mac">Скачать</Anchor>
        <Anchor href="https://example.com/product/calls">Внешняя</Anchor>
      </>
    ));
    for (const name of ['Скачать', 'Внешняя']) {
      const link = screen.getByRole('link', { name });
      expect(link.classList.contains('doc-surface-link')).toBe(false);
      expect(link.querySelector('svg.docs-icon')).toBeNull();
    }
  });

  it('does not add an icon when wrapping an image', () => {
    render(() => (
      <Anchor href="/product/calls">
        <img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="Звонки" />
      </Anchor>
    ));
    const link = screen.getByRole('link', { name: 'Звонки' });
    expect(link.classList.contains('doc-surface-link')).toBe(false);
    expect(link.querySelector('svg.docs-icon')).toBeNull();
  });
});
