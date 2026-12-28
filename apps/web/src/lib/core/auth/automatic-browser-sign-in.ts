/**
 * Whether the signed-out desktop app may open the browser on its own. It does
 * so once per launch, so a person who closed the tab is not sent back to it,
 * and never after they signed out: they would be signed straight in again.
 */

/** Kept across launches until the next sign-in. */
const SIGNED_OUT_BY_CHOICE = 'rox-signed-out-by-choice';
/** Kept for this launch: the webview drops session storage when it quits. */
const OPENED_THIS_LAUNCH = 'rox-browser-sign-in-opened';

type Storages = {
  local: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  session: Pick<Storage, 'getItem' | 'setItem'>;
};

const browserStorages = (): Storages => ({
  local: localStorage,
  session: sessionStorage,
});

export function rememberSignOutByChoice(storages = browserStorages()): void {
  storages.local.setItem(SIGNED_OUT_BY_CHOICE, 'true');
}

export function forgetSignOutByChoice(storages = browserStorages()): void {
  storages.local.removeItem(SIGNED_OUT_BY_CHOICE);
}

/** True for the first caller of a launch that may open the browser. */
export function claimAutomaticBrowserSignIn(
  storages = browserStorages()
): boolean {
  if (storages.local.getItem(SIGNED_OUT_BY_CHOICE)) return false;
  if (storages.session.getItem(OPENED_THIS_LAUNCH)) return false;
  storages.session.setItem(OPENED_THIS_LAUNCH, 'true');
  return true;
}
