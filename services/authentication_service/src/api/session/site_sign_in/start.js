// Runs on /session/site/start: gets a one-time code for the site that sent the
// visitor and goes back there. The answer travels in the fragment, which no
// server and no Referer header sees.
(async () => {
  const { client, callback, login } = document.documentElement.dataset;
  const asked = new URLSearchParams(location.search);
  const state = asked.get('state') ?? '';
  const challenge = asked.get('code_challenge') ?? '';

  const goBack = (answer) =>
    location.replace(`${callback}#${new URLSearchParams({ ...answer, state })}`);
  const send = (path, body) =>
    fetch(path, {
      method: 'POST',
      headers: body ? { 'content-type': 'application/json' } : {},
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
  const authorize = () =>
    send('authorize', { client, code_challenge: challenge });

  try {
    let answer = await authorize();
    // The access token is short-lived: renew it once, as the app does.
    if (answer.status === 401 && (await send('../../jwt/refresh')).ok) {
      answer = await authorize();
    }
    if (answer.ok) return goBack({ code: (await answer.json()).code });
    if (answer.status !== 401) return goBack({ error: 'unavailable' });
    if (asked.get('prompt') !== 'login') {
      return goBack({ error: 'login_required' });
    }
    // The app's page returns here without `prompt`, so this never loops.
    const back = new URLSearchParams({ client, state, code_challenge: challenge });
    location.replace(
      `${login}?redirect=${encodeURIComponent(`/site-sign-in?${back}`)}`
    );
  } catch {
    goBack({ error: 'unavailable' });
  }
})();
