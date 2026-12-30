import {
  refreshGlobalIconStyle,
  useSidebarPrefsOrFallback,
} from '@components/app/sidebar-next/use-sidebar-prefs';
import { cleanup, render } from '@solidjs/testing-library';
import { createRoot } from 'solid-js';
import { afterEach, describe, expect, it } from 'vitest';
import { EntityIcon } from './EntityIcon';

const PREFS_KEY = 'macro:sidebar:prefs';

function setIconPrefs(
  iconSet: 'phosphor' | 'rune' | 'isometric',
  isometricLook: 'accent' | 'glass' | 'mono' = 'accent'
) {
  createRoot((dispose) => {
    const store = useSidebarPrefsOrFallback();
    store.setSidebarStyle({ iconSet, isometricLook });
    dispose();
  });
}

afterEach(() => {
  cleanup();
  localStorage.removeItem(PREFS_KEY);
  refreshGlobalIconStyle();
});

describe('EntityIcon isometric pack integration', () => {
  it('renders default Phosphor icons until isometric is selected', () => {
    const view = render(() => <EntityIcon targetType="document" size="md" />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.getAttribute('data-icon-set')).toBeNull();
    expect(root.querySelector('svg[data-icon-set="isometric"]')).toBeNull();
  });

  it('reactively switches to isometric 3D glyphs and updates looks without a provider', () => {
    const view = render(() => <EntityIcon targetType="database" size="md" />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.getAttribute('data-icon-set')).toBeNull();

    setIconPrefs('isometric', 'accent');
    expect(root.getAttribute('data-icon-set')).toBe('isometric');
    expect(
      root
        .querySelector('svg[data-icon-set="isometric"]')
        ?.getAttribute('data-isometric-look')
    ).toBe('accent');

    setIconPrefs('isometric', 'glass');
    expect(
      root
        .querySelector('svg[data-icon-set="isometric"]')
        ?.getAttribute('data-isometric-look')
    ).toBe('glass');

    setIconPrefs('phosphor');
    expect(root.getAttribute('data-icon-set')).toBeNull();
  });

  it('forces the mono look when theme="monochrome" is requested', () => {
    setIconPrefs('isometric', 'accent');
    const view = render(() => (
      <EntityIcon targetType="task" size="md" theme="monochrome" />
    ));
    const svg = view.container.querySelector('svg[data-icon-set="isometric"]');
    expect(svg?.getAttribute('data-isometric-look')).toBe('mono');
  });

  it('maps file extension aliases and unknown targets to isometric glyphs', () => {
    setIconPrefs('isometric', 'mono');
    const pyView = render(() => <EntityIcon targetType="py" size="md" />);
    expect(
      pyView.container.firstElementChild?.getAttribute('data-icon-set')
    ).toBe('isometric');
    pyView.unmount();

    const unknownView = render(() => (
      <EntityIcon targetType="totally-unknown-type" size="md" />
    ));
    expect(
      unknownView.container.firstElementChild?.getAttribute('data-icon-set')
    ).toBe('isometric');
  });

  it('keeps custom emoji, custom macro appearance icons, company logos, and provider logos overriding isometric glyphs', () => {
    setIconPrefs('isometric', 'accent');

    const emojiView = render(() => (
      <EntityIcon
        targetType="document"
        appearance={{ icon: { kind: 'emoji', value: '📘' } }}
      />
    ));
    expect(
      emojiView.container.firstElementChild?.getAttribute('data-icon-set')
    ).toBeNull();
    expect(emojiView.container.textContent).toContain('📘');
    emojiView.unmount();

    const macroIconView = render(() => (
      <EntityIcon
        targetType="document"
        appearance={{ icon: { kind: 'macro', name: 'star' } }}
      />
    ));
    expect(
      macroIconView.container.firstElementChild?.getAttribute('data-icon-set')
    ).toBeNull();
    macroIconView.unmount();

    const logoView = render(() => (
      <EntityIcon
        targetType="crm_company"
        iconUrl="https://example.com/logo.png"
      />
    ));
    expect(
      logoView.container.firstElementChild?.getAttribute('data-icon-set')
    ).toBeNull();
    logoView.unmount();

    const providerView = render(() => (
      <EntityIcon targetType="external_chat" provider="telegram" />
    ));
    expect(
      providerView.container.firstElementChild?.getAttribute('data-icon-set')
    ).toBeNull();
  });
});
