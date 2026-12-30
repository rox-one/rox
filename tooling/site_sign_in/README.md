# Sign-in on Rox's other sites

`rox-sso.js` recognizes a visitor who is signed in to Rox on the sites listed in
`Site` in `services/authentication_service/src/api/session/site_sign_in.rs`.
The sites stay open to everyone. A site learns the visitor's name and never gets
a session or a token.

1. The page appears as for a guest, or with the name known from before.
2. The script asks `/auth/session/site/ready`, without cookies: the proxy of
   app.rox.one allows them only from the app's own origins. An error, no answer
   within 3 seconds, or a visitor who already uses the page: nothing happens. A
   press on "Войти" then opens Rox's own login page.
3. The browser goes through `/auth/session/site/start` on app.rox.one, which
   sends it back to `/rox-sso` on the site, with a one-time code or with
   `login_required`. A page cannot ask in the background: browsers withhold one
   site's cookies from another.
4. `/rox-sso` trades the code for the names and returns to the first page.

A known visitor is looked up again after 12 hours, a guest after an hour, or
after 5 minutes when they come from rox.one. So a sign-out in Rox can take up to
12 hours to show on a site. "Выйти на этом сайте" forgets the visitor there until
they press "Войти".

## Including it

- Serve a copy, byte for byte, and load it on every page:
  `<script defer src="/rox-sso.js" data-rox-site="media"></script>`. Inline works
  too.
- Answer `/rox-sso` with a page that has only this script, `noindex` and
  `no-store`. rox.computer uses `/console/rox-sso`, which its server already
  answers with the shell: `callback_path` in the service, `CALLBACK` here.
- Allow `connect-src https://app.rox.one` in the content policy.
- `<span data-rox-visitor></span>` becomes the "Войти" button or the visitor's
  menu; `data-rox-visitor="known"` stays empty for a guest, and
  `data-rox-compact` shows one letter on a phone.
- `<input data-rox-fill="email">` (or `name`) is filled when empty. Only the
  sites in `sees_email` get an email, and only the address the person chose to
  show, never the one they sign in with.
- A site's own code listens to the `rox-visitor` event on `document` and calls
  `window.roxSso`: `signIn()`, `signOut()`, and `show()` after it renders a place
  itself.
- `data-rox-exchange="/path"` redeems the code on the site's own server, for a
  site with sessions. That server posts the same form to
  `/auth/session/site/token`, and ends its session on `DELETE` of that path.
- The script does nothing at any address but the site's own (`HOSTS`).

The profile in `localStorage` is for display. Never let a visitor do or see
anything because of it: they can edit it.

Never add a site to `rox_cors`: it would open the whole API to it.

Publish the auth service and the web app (`/site-sign-in`) before a site.
