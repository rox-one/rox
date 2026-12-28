// Recognizes a visitor who is signed in to Rox on Rox's other sites.
// How it works, how a site includes it: README.md beside this file. This file
// is the one source: a site carries a copy, byte for byte.
(() => {
  const APP = 'https://app.rox.one';
  const SERVICE = `${APP}/auth/session/site`;
  const LOGIN = `${APP}/app/login`;
  const MINUTE = 60_000;
  /** How often a known visitor and a guest are looked up again. */
  const KNOWN_FOR = 12 * 60 * MINUTE;
  const GUEST_FOR = 60 * MINUTE;
  /** A guest who comes straight from Rox may have just signed in there. */
  const FROM_ROX_FOR = 5 * MINUTE;
  const PATIENCE = 3000;

  const { roxSite: site, roxExchange: exchange } =
    document.currentScript.dataset;
  // Rox answers each site at one address. At another one that serves the same
  // page (a preview, a proxy) there is nothing to do.
  const HOSTS = {
    stats: 'stats.rox.one',
    status: 'status.rox.one',
    computer: 'rox.computer',
    media: 'rox.media',
    directory: 'rox.directory',
    ventures: 'rox.ventures',
  };
  if (location.hostname !== HOSTS[site]) return;
  const CALLBACK = site === 'computer' ? '/console/rox-sso' : '/rox-sso';

  // Private windows and strict settings can refuse storage. The site then
  // works as for a guest.
  const read = (store, key) => {
    try {
      return JSON.parse(window[store].getItem(key));
    } catch {
      return null;
    }
  };
  const write = (store, key, value) => {
    try {
      if (value === null) window[store].removeItem(key);
      else window[store].setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  };

  const base64url = (bytes) =>
    btoa(String.fromCharCode(...bytes))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replaceAll('=', '');
  const secret = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

  /** Leaves for app.rox.one, which sends the visitor back to CALLBACK. */
  async function ask(prompt) {
    const attempt = {
      state: secret(),
      verifier: secret(),
      back: location.pathname + location.search + location.hash,
      top: Math.round(scrollY),
    };
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(attempt.verifier)
    );
    // Written before leaving: whatever happens there, no loop comes of it.
    if (
      !write('localStorage', 'rox-sso-asked', Date.now()) ||
      !write('sessionStorage', 'rox-sso', attempt)
    ) {
      // Without storage nobody can be brought back. A press still leads to Rox.
      if (prompt) location.assign(LOGIN);
      return;
    }
    const query = new URLSearchParams({
      client: site,
      state: attempt.state,
      code_challenge: base64url(new Uint8Array(digest)),
    });
    if (prompt) query.set('prompt', prompt);
    const start = `${SERVICE}/start?${query}`;
    if (prompt) location.assign(start);
    else location.replace(start);
  }

  let touched = false;
  for (const event of ['pointerdown', 'keydown', 'wheel', 'touchstart'])
    addEventListener(event, () => (touched = true), {
      once: true,
      passive: true,
      capture: true,
    });

  const comesFromRox = () => {
    try {
      return ['rox.one', 'app.rox.one'].includes(
        new URL(document.referrer).hostname
      );
    } catch {
      return false;
    }
  };

  function due() {
    const age = Date.now() - (read('localStorage', 'rox-sso-asked') ?? 0);
    if (read('localStorage', 'rox-visitor')) return age > KNOWN_FOR;
    return age > (comesFromRox() ? FROM_ROX_FOR : GUEST_FOR);
  }

  /** `null` when Rox is down, blocked or too old. The site does not depend on it. */
  async function ready() {
    try {
      const response = await fetch(`${SERVICE}/ready`, {
        credentials: 'include',
        signal: AbortSignal.timeout(PATIENCE),
      });
      return response.ok ? await response.json() : null;
    } catch {
      return null;
    }
  }

  /** Looks the visitor up without being asked, when nothing speaks against it. */
  async function lookUp() {
    if (
      navigator.webdriver ||
      /bot|crawl|spider|slurp|preview|lighthouse/i.test(navigator.userAgent) ||
      !crypto.subtle ||
      read('localStorage', 'rox-sso-off') ||
      !due()
    )
      return;
    if (document.prerendering)
      await new Promise((seen) =>
        document.addEventListener('prerenderingchange', seen, { once: true })
      );
    const answer = await ready();
    if (!answer) return;
    // Browsers send Rox's cookies from its own subdomains, so there the answer
    // is final. From another domain "no" can also mean "withheld".
    if (!answer.signed_in && location.hostname.endsWith('.rox.one')) {
      write('localStorage', 'rox-sso-asked', Date.now());
      await know(null);
      return;
    }
    // Never take the page away from someone who has started to use it.
    if (!touched) await ask();
  }

  async function redeem(code, verifier) {
    const fields = { client: site, code, code_verifier: verifier };
    // A form needs no preflight. A site with a server of its own redeems the
    // code there and starts its own session.
    const response = await fetch(exchange ?? `${SERVICE}/token`, {
      method: 'POST',
      body: new URLSearchParams(fields),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`rox-sso ${response.status}`);
    return response.json();
  }

  /** On CALLBACK: takes the answer and returns to the page the visitor was on. */
  async function finish() {
    const answer = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, '', CALLBACK);
    const attempt = read('sessionStorage', 'rox-sso');
    write('sessionStorage', 'rox-sso', null);
    if (attempt && answer.get('state') === attempt.state) {
      try {
        if (answer.get('code'))
          await know(await redeem(answer.get('code'), attempt.verifier));
        else if (answer.get('error') === 'login_required') await know(null);
      } catch (error) {
        console.warn(error);
      }
      if (attempt.top) write('sessionStorage', 'rox-sso-top', attempt.top);
    }
    const back = new URL(attempt?.back ?? '/', location.origin);
    location.replace(
      back.origin === location.origin && back.pathname !== CALLBACK ? back : '/'
    );
  }

  async function know(visitor) {
    const left = !visitor && read('localStorage', 'rox-visitor');
    write('localStorage', 'rox-visitor', visitor);
    // The site's own session ends with the visitor.
    if (left && exchange)
      await fetch(exchange, {
        method: 'DELETE',
        keepalive: true,
        signal: AbortSignal.timeout(PATIENCE),
      }).catch(console.warn);
    show();
  }

  const signIn = async () => {
    write('localStorage', 'rox-sso-off', null);
    if (await ready()) await ask('login');
    else location.assign(LOGIN);
  };
  /** Forgets the visitor on this site only. Rox itself stays signed in. */
  const signOut = () => {
    write('localStorage', 'rox-sso-off', true);
    return know(null);
  };

  const WORDS = {
    ru: ['Войти', 'Открыть Rox', 'Выйти на этом сайте'],
    en: ['Sign in', 'Open Rox', 'Sign out of this site'],
  };
  const words = () => WORDS[document.documentElement.lang] ?? WORDS.ru;

  const element = (tag, properties, ...children) => {
    const made = Object.assign(document.createElement(tag), properties);
    made.append(...children);
    return made;
  };

  const STYLE = `
.rox-visitor{position:relative;display:inline-block;font-size:inherit;white-space:nowrap}
.rox-visitor button,.rox-visitor summary{font:inherit;color:inherit;background:none;border:0;padding:6px 0;cursor:pointer;list-style:none}
.rox-visitor summary{max-width:16ch;overflow:hidden;text-overflow:ellipsis}
.rox-visitor summary::-webkit-details-marker{display:none}
.rox-visitor div{position:absolute;right:0;top:100%;z-index:50;display:grid;gap:2px;min-width:180px;padding:12px 16px;border:1px solid #8884;border-radius:12px;background:Canvas;color:CanvasText;box-shadow:0 8px 24px #0002}
.rox-visitor div>*{display:block;color:inherit;text-align:left;text-decoration:none;padding:6px 0}
.rox-visitor div span{overflow:hidden;text-overflow:ellipsis;opacity:.7}
.rox-visitor :is(a,button,summary):focus-visible{outline:2px solid currentColor;outline-offset:2px;border-radius:4px}
@media(max-width:600px){
.rox-visitor[data-rox-compact] summary{display:grid;place-content:center;max-width:none;width:36px;height:36px;padding:0;border-radius:50%;background:#8883;font-size:0}
.rox-visitor[data-rox-compact] summary::before{content:attr(data-letter);font-size:15px}
}`;

  function menu(visitor) {
    const [enter, open, leave] = words();
    if (!visitor)
      return element('button', {
        type: 'button',
        textContent: enter,
        onclick: signIn,
      });
    const username = visitor.username && `@${visitor.username}`;
    const summary = element('summary', {
      textContent: username ?? visitor.name,
    });
    summary.dataset.letter = [...visitor.name][0].toUpperCase();
    return element(
      'details',
      {},
      summary,
      element(
        'div',
        {},
        element('span', { textContent: visitor.name }),
        element('a', { href: `${APP}/app`, textContent: open }),
        element('button', {
          type: 'button',
          textContent: leave,
          onclick: signOut,
        })
      )
    );
  }

  /** Fills the site's places for the visitor, and tells its own code. */
  function show() {
    const visitor = read('localStorage', 'rox-visitor');
    const places = document.querySelectorAll('[data-rox-visitor]');
    if (places.length && !document.getElementById('rox-visitor-style'))
      document.head.append(
        element('style', { id: 'rox-visitor-style', textContent: STYLE })
      );
    for (const place of places) {
      place.classList.add('rox-visitor');
      const silent = !visitor && place.dataset.roxVisitor === 'known';
      place.replaceChildren(...(silent ? [] : [menu(visitor)]));
    }
    for (const field of document.querySelectorAll('input[data-rox-fill]')) {
      const known = visitor?.[field.dataset.roxFill];
      // Only an empty field, or the value put there before.
      if (field.value && field.value !== field.dataset.roxFilled) continue;
      field.value = known ?? '';
      field.dataset.roxFilled = field.value;
    }
    document.dispatchEvent(new CustomEvent('rox-visitor', { detail: visitor }));
  }

  window.roxSso = {
    show,
    signIn,
    signOut,
  };

  if (location.pathname === CALLBACK) {
    // rox.computer answers with its shell, which must not flash.
    document.documentElement.style.visibility = 'hidden';
    finish();
    return;
  }
  const start = () => {
    show();
    const top = read('sessionStorage', 'rox-sso-top');
    write('sessionStorage', 'rox-sso-top', null);
    if (top && !touched) scrollTo({ top, behavior: 'instant' });
    lookUp();
  };
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
  // The page switched its language.
  new MutationObserver(show).observe(document.documentElement, {
    attributeFilter: ['lang'],
  });
  // Another tab signed in or out.
  addEventListener('storage', ({ key }) => {
    if (key === 'rox-visitor') show();
  });
  document.addEventListener('click', ({ target }) => {
    for (const open of document.querySelectorAll('.rox-visitor details[open]'))
      if (!open.contains(target)) open.open = false;
  });
  document.addEventListener('keydown', ({ key }) => {
    if (key !== 'Escape') return;
    for (const open of document.querySelectorAll('.rox-visitor details[open]'))
      open.open = false;
  });
})();
