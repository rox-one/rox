# Web auth & reload lifecycle

Browser and native sign-in, session logout, login storage hints, and OTA reload
holds (`src/lib/core/auth/`, `src/lib/core/util/reloadForNewerBuild.ts`).

## Gotchas

- **Login hints & confirmed 401:** Write `syncLoginStorage(true)` before hosted
  SSO redirects and on native code redemption (session cookies are HttpOnly /
  native-jar). On a confirmed 401, disable cache sessions and clear login hints.
- **Sign-out order:** `signOutDevice` (`logout.ts`) suspends refreshes and
  closes Soup sockets before `POST /logout` so late responses cannot repopulate
  the cache after sign-out.
- **OTA reload holds:** Wrap unsaved drafts and native auth sheets in
  `holdAutomaticReload` / `createAutomaticReloadHold` so build-update reloads
  wait until the flow completes.
- **Desktop OAuth callbacks:** Keep desktop OAuth consent in the system browser
  returning via `rox://` (`desktopAppLink`: `rox:///login`,
  `rox:///github-link-callback`).

- **Provider returns:** a return address that will carry a session code names its
  attempt (`sso-attempt.ts`); `?token=` is redeemed only for an own attempt.
- **Desktop sign-in:** the system offers the site's passkeys to browsers and
  not to the app's own pages, so the desktop app signs in through the browser:
  `/desktop-sign-in` sends a one-time code to the app's loopback port. The page
  takes a port, never an address, and needs a press. The app opens it unasked
  once per launch and never after a sign-out (`automatic-browser-sign-in.ts`).

## Checks

- `just test src/lib/core/auth src/lib/core/util/reloadForNewerBuild.test.ts`
  (from `apps/web`)
