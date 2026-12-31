import {
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
} from '@app/lib/i18n/languages';
import en from '@app/lib/i18n/locales/en/inbox-link-return';
import ru from '@app/lib/i18n/locales/ru/inbox-link-return';
import { desktopAppLink } from '@core/auth/desktop-app-link';

/** The browser page a desktop inbox connect returns to, on the web origin. */
export const DESKTOP_INBOX_LINK_RETURN_PATH = '/app/inbox-link-return.html';

const DESKTOP_INBOX_LINK_CALLBACK = desktopAppLink('/inbox-link-callback');

/** The query keys the auth service's callback sets on the return URL. */
const CALLBACK_KEYS = [
  'link_id',
  'token',
  'email_link_error',
  'email_link_notice',
  'provider',
];

type Texts = typeof en;

/**
 * The page's texts, from its own catalog alone: the browser may be opening Rox
 * for the first time, and the hand-off should not wait for every translation.
 */
function pageTexts(): Texts {
  let language: string | null = null;
  try {
    language = localStorage.getItem(LANGUAGE_STORAGE_KEY);
  } catch {
    // Blocked storage: the default language.
  }
  return (language ?? DEFAULT_LANGUAGE) === 'ru' ? ru : en;
}

const ERROR_TEXT: Record<string, keyof Texts> = {
  cancelled: 'cancelled',
  expired: 'expired',
  admin_consent_required: 'adminConsent',
  gmail_not_granted: 'emailNotGranted',
};

/** Only the table's own codes; the query is anyone's to write. */
function errorText(error: string): keyof Texts {
  return Object.hasOwn(ERROR_TEXT, error) ? ERROR_TEXT[error] : 'failed';
}

/**
 * Standalone browser page for a desktop inbox connect; no Macro browser login
 * is needed. The provider's consent ends here instead of on a `rox://`
 * redirect, which would leave the provider's last page on screen: the page
 * says how the connect ended and hands the callback to the app.
 */
export function mountDesktopInboxLinkReturn(
  root: HTMLElement,
  returnToApp: (href: string) => void = (href) => window.location.assign(href)
) {
  const texts = pageTexts();
  document.documentElement.lang = texts === ru ? 'ru' : 'en';
  document.title = texts.title;
  const params = new URLSearchParams(window.location.search);
  history.replaceState(null, '', window.location.pathname);
  const error = params.get('email_link_error');
  if (!error && !params.get('link_id')) {
    root.textContent = texts.linkExpired;
    return;
  }
  const callback = new URL(DESKTOP_INBOX_LINK_CALLBACK);
  for (const key of CALLBACK_KEYS) {
    const value = params.get(key);
    if (value !== null) callback.searchParams.set(key, value);
  }
  const yandex = params.get('provider') === 'yandex';
  root.textContent =
    texts[
      error
        ? errorText(error)
        : yandex &&
            params.get('email_link_notice') === 'yandex_activation_pending'
          ? 'yandexPending'
          : yandex && !params.get('token')?.trim()
            ? 'failed'
            : 'finished'
    ];
  const link = document.createElement('a');
  link.href = callback.href;
  link.textContent = texts.returnToRox;
  root.appendChild(link);
  // Hand back to the app without waiting for a click; the link stays as the
  // fallback when the browser blocks or the person dismisses the prompt.
  returnToApp(callback.href);
}
