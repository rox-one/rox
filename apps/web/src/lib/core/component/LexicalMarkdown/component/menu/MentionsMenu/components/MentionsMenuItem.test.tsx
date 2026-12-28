import { cleanup, render } from '@solidjs/testing-library';
import { afterEach, expect, it, vi } from 'vitest';
import type { MentionItem } from '../../../../utils/mentionsUtils';
import { MentionsMenuItem } from './MentionsMenuItem';

vi.mock('@core/component/UserIcon', () => ({ UserIcon: () => null }));
vi.mock('@core/user', async (original) => ({
  ...(await original<typeof import('@core/user')>()),
  getShownEmailFor: () => 'lin@rox.one',
}));
afterEach(cleanup);

it('never carries the login address of a person shown by another one', () => {
  const id = 'macro|login.private@example.org';
  const { container } = render(() => (
    <MentionsMenuItem
      item={
        {
          kind: 'user',
          id,
          data: { id, email: 'login.private@example.org', name: 'lin' },
        } as MentionItem
      }
      index={0}
      selected={false}
      itemAction={() => {}}
      setIndex={() => {}}
      setOpen={() => {}}
    />
  ));
  expect(container.innerHTML).toContain('lin@rox.one');
  expect(container.innerHTML).not.toContain('login.private');
});
