import { describe, expect, it } from 'vitest';
import { gitlabOrigin, gitlabTokenPage } from './gitlab';

describe('gitlabOrigin', () => {
  it.each([
    ['gitlab.com', 'https://gitlab.com'],
    [' https://git.example.org/group/project ', 'https://git.example.org'],
    ['git.example.org:8443', 'https://git.example.org:8443'],
  ])('reads %s', (typed, origin) => {
    expect(gitlabOrigin(typed)).toBe(origin);
  });

  it.each(['', 'gitlab', 'http://git.example.org', 'javascript:alert(1)'])(
    'has no page to open for %s',
    (typed) => {
      expect(gitlabOrigin(typed)).toBeUndefined();
    }
  );
});

it('asks only for reading on the token page', () => {
  expect(gitlabTokenPage('https://gitlab.com')).toBe(
    'https://gitlab.com/-/user_settings/personal_access_tokens?name=Rox&scopes=read_api'
  );
});
