import { expect, it, vi } from 'vitest';
import { agentSenderCard, messageSenderCard } from './sender-card';

vi.mock('@core/user', async () => ({
  ...(await import('@core/user/roxId')),
  getDisplayName: () => 'Lin Private',
}));

const person = { sender_id: 'macro|lin@example.com' };
const bot = {
  type: 'bot',
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Helper',
  avatar_url: 'https://example.com/a.png',
} as never;
const user = { type: 'user', id: 'macro|lin@example.com' } as never;

it('opens a card for a person, without naming the address in their id', () => {
  expect(messageSenderCard(person, user)).toEqual({
    displayName: 'Lin Private',
    id: 'macro|lin@example.com',
  });
  expect(agentSenderCard(person, user)).toBeUndefined();
});

it('opens a card for an agent with its picture', () => {
  const card = messageSenderCard(
    { sender_id: 'bot|00000000-0000-0000-0000-000000000001' },
    bot
  );
  expect(card?.photoUrl).toBe('https://example.com/a.png');
});

it('opens none for a guest or an author without an account', () => {
  expect(
    messageSenderCard({ ...person, guest_name: 'Visitor' }, user)
  ).toBeUndefined();
  expect(
    messageSenderCard({ sender_id: 'imported-author' }, user)
  ).toBeUndefined();
});
