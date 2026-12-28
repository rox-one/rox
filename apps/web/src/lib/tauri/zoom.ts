import { t } from '@app/lib/i18n';
import { makePersistedState } from '@app/lib/persistence';
import { registerHotkey } from '@core/hotkey/hotkeys';
import { TOKENS } from '@core/hotkey/tokens';
import { isTouchDevice } from '@core/mobile/isTouchDevice';
import { fireAndForget } from '@core/util/fireAndForget';
import { isDesktopPlatform } from '@core/util/platform';
import MagnifyingGlass from '@icon/system/regular/magnifying-glass.svg';
import MagnifyingGlassMinus from '@icon/system/regular/magnifying-glass-minus.svg';
import MagnifyingGlassPlus from '@icon/system/regular/magnifying-glass-plus.svg';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { createEffect, createSignal } from 'solid-js';
import { z } from 'zod';

/**
 * Interface scale. The desktop webview has no zoom of its own: wry's
 * `zoomHotkeysEnabled` is Windows-only and Tauri's default menu has no zoom
 * items, so cmd/ctrl with +, - and 0 does nothing until the app binds them.
 *
 * In a browser those keys stay the browser's. The app scales its root font
 * size there, which every rem size follows, and `index.html` does the same to
 * the boot shell from the same storage key.
 */

/** Chrome's zoom stops, trimmed to the range the app layout stays usable in. */
const ZOOM_STEPS = [
  0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2,
] as const;
/** In a browser its own zoom covers the extremes. */
const WEB_ZOOM_STEPS = ZOOM_STEPS.filter((step) => step >= 0.75 && step <= 1.5);

/** Two presses of the browser's "zoom out" under 100%: more fits the window. */
const DEFAULT_ZOOM = 0.8;

const DESKTOP_STORAGE_KEY = 'macro:desktop:zoom';
const WEB_STORAGE_KEY = 'macro:web:zoom';
const storageKey = () =>
  isDesktopPlatform() ? DESKTOP_STORAGE_KEY : WEB_STORAGE_KEY;

const zoomSchema = z
  .number()
  .min(ZOOM_STEPS[0])
  .max(ZOOM_STEPS[ZOOM_STEPS.length - 1]);

function readStoredZoom(): number | undefined {
  if (typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(storageKey());
    if (raw === null) return;
    const parsed = zoomSchema.safeParse(Number(raw));
    return parsed.success ? parsed.data : undefined;
  } catch {
    // Storage may be unavailable or blocked; the default is a fine start.
    return;
  }
}

function writeStoredZoom(value: number): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(storageKey(), String(value));
  } catch {
    // Storage may be unavailable or full. The zoom still applies this session.
  }
}

const [zoom, setZoom] = makePersistedState(createSignal<number>(DEFAULT_ZOOM), {
  storages: { restore: readStoredZoom, write: writeStoredZoom },
});

/** The interface scale the person sees; 1 is 100%. */
export const interfaceZoom = zoom;

/** Phones and tablets scale text through the system instead. */
export const canZoomInterface = (): boolean => !isTouchDevice();

/** The scales offered in Settings. */
export const zoomChoices = (): readonly number[] =>
  isDesktopPlatform() ? ZOOM_STEPS : WEB_ZOOM_STEPS;

/** Scales the interface and remembers it on this device. */
export function setInterfaceZoom(factor: number): void {
  setZoom(factor);
}

/** Moves to the neighbouring stop, so an off-step saved factor still steps. */
function stepZoom(direction: 1 | -1): void {
  const current = zoom();
  const next =
    direction === 1
      ? ZOOM_STEPS.find((step) => step > current)
      : ZOOM_STEPS.findLast((step) => step < current);
  if (next === undefined) return;
  setInterfaceZoom(next);
}

/**
 * Scales the app in a browser while `enabled`. Guests on public pages
 * (sign-in, booking, forms) keep the browser's own size.
 */
export function useWebZoom(enabled: () => boolean): void {
  if (isDesktopPlatform() || !canZoomInterface()) return;
  const root = document.documentElement;
  createEffect(() => {
    // Of the browser's own text size, which the person may have raised.
    root.style.fontSize = enabled() ? `${zoom() * 100}%` : '';
  });
}

/**
 * Applies the zoom and binds the browser zoom hotkeys. Every launch starts
 * the webview at 100%, so the factor has to be applied again.
 */
export function useDesktopZoom(): void {
  if (!isDesktopPlatform()) return;

  createEffect(() => {
    const factor = zoom();
    // The macOS window buttons don't zoom with the page; what has to clear
    // them divides by this.
    document.documentElement.style.setProperty(
      '--desktop-zoom',
      String(factor)
    );
    // Rejects while the webview is being torn down or reloaded, where the next
    // launch re-applies the saved factor anyway.
    fireAndForget(getCurrentWebview().setZoom(factor), 'desktop-zoom');
  });

  registerHotkey({
    hotkeyToken: TOKENS.global.zoomIn,
    // '+' alone covers the numeric keypad, which sends it without shift.
    hotkey: ['cmd+=', 'shift+cmd+=', 'cmd++'],
    scopeId: 'global',
    description: () => t('commands.zoomIn'),
    keyDownHandler: (e) => {
      e?.preventDefault();
      stepZoom(1);
      return true;
    },
    runWithInputFocused: true,
    icon: MagnifyingGlassPlus,
    keywords: ['zoom', 'bigger', 'larger', 'text size'],
  });

  registerHotkey({
    hotkeyToken: TOKENS.global.zoomOut,
    hotkey: 'cmd+-',
    scopeId: 'global',
    description: () => t('commands.zoomOut'),
    keyDownHandler: (e) => {
      e?.preventDefault();
      stepZoom(-1);
      return true;
    },
    runWithInputFocused: true,
    icon: MagnifyingGlassMinus,
    keywords: ['zoom', 'smaller', 'text size'],
  });

  registerHotkey({
    hotkeyToken: TOKENS.global.zoomReset,
    hotkey: 'cmd+0',
    scopeId: 'global',
    description: () =>
      t('commands.zoomReset', { percent: Math.round(DEFAULT_ZOOM * 100) }),
    condition: () => zoom() !== DEFAULT_ZOOM,
    keyDownHandler: (e) => {
      e?.preventDefault();
      setInterfaceZoom(DEFAULT_ZOOM);
      return true;
    },
    runWithInputFocused: true,
    icon: MagnifyingGlass,
    keywords: ['zoom', 'reset', '100%'],
  });
}
