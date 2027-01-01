export const GITLAB_COM = 'gitlab.com';

function parseUrl(address: string): URL | undefined {
  try {
    return new URL(address);
  } catch {
    return undefined;
  }
}

/**
 * The origin of the GitLab a person typed, with or without `https://`, or
 * undefined. Only for the link to its token page: the server decides which
 * address it connects to.
 */
export function gitlabOrigin(supplied: string): string | undefined {
  const typed = supplied.trim();
  const address = /^[a-z][a-z\d+.-]*:\/\//i.test(typed)
    ? typed
    : `https://${typed}`;
  const url = parseUrl(address);
  return url?.protocol === 'https:' && url.hostname.includes('.')
    ? url.origin
    : undefined;
}

/** GitLab's new-token page with the name and the one scope filled in. */
export const gitlabTokenPage = (origin: string): string =>
  `${origin}/-/user_settings/personal_access_tokens?name=Rox&scopes=read_api`;
