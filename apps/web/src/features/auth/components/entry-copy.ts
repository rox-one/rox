import { interfaceLanguage } from '@app/lib/i18n';

/**
 * Single source of truth for sign-in screen copy.
 * The start screen ("Welcome to Rox" + canonical manifesto) is ALWAYS English
 * and untranslated (`translate="no"`), while all subsequent onboarding/app
 * screens remain Russian by default.
 */
export type EntryCopy = {
  readonly welcome: (name: string) => string;
  readonly tagline: typeof CANONICAL_TAGLINE;
  readonly agentTitle: string;
  readonly agentSubtitle: string;
  readonly continueEmail: string;
  readonly continueApple: string;
  readonly continueBrowser: string;
  readonly openBrowserAgain: string;
  readonly browserWaiting: string;
  readonly browserTimedOut: string;
  readonly browserFailed: string;
  readonly usePasskey: string;
  readonly passkeyInBrowser: string;
  readonly passwordPlaceholder: string;
  readonly continue: string;
  readonly back: string;
};

export const CANONICAL_TAGLINE =
  'One workspace - for you, agents and teams. AI-native and 2027-ready. Engineered for speed and security in Rust. Open source & free.' as const;

const ru: EntryCopy = {
  welcome: (name) => `Welcome to ${name}`,
  tagline: CANONICAL_TAGLINE,
  agentTitle: 'Sign up as an agent',
  agentSubtitle: 'Use your email address. You get an SDK token next.',
  continueEmail: 'Continue with email',
  continueApple: 'Continue with Apple',
  continueBrowser: 'Continue in browser',
  openBrowserAgain: 'Open the browser again',
  browserWaiting:
    'Confirm it’s you in your browser. Rox opens by itself after that.',
  browserTimedOut: 'The browser did not answer in time. Please try again.',
  browserFailed: 'Could not sign in through the browser. Please try again.',
  usePasskey: 'Sign in with a passkey',
  passkeyInBrowser:
    'Your passkey works in the browser. Continue there to finish signing in.',
  passwordPlaceholder: 'Password',
  continue: 'Continue',
  back: 'Back to sign in',
};

const en: EntryCopy = {
  welcome: (name) => `Welcome to ${name}`,
  tagline: CANONICAL_TAGLINE,
  agentTitle: 'Sign up as an agent',
  agentSubtitle: 'Use your email address. You get an SDK token next.',
  continueEmail: 'Continue with email',
  continueApple: 'Continue with Apple',
  continueBrowser: 'Continue in browser',
  openBrowserAgain: 'Open the browser again',
  browserWaiting:
    'Confirm it’s you in your browser. Rox opens by itself after that.',
  browserTimedOut: 'The browser did not answer in time. Please try again.',
  browserFailed: 'Could not sign in through the browser. Please try again.',
  usePasskey: 'Sign in with a passkey',
  passkeyInBrowser:
    'Your passkey works in the browser. Continue there to finish signing in.',
  passwordPlaceholder: 'Password',
  continue: 'Continue',
  back: 'Back to sign in',
};

export function entryCopy(): EntryCopy {
  return interfaceLanguage() === 'en' ? en : ru;
}
