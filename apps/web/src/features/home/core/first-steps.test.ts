import { expect, it } from 'vitest';
import { stepsDone } from './first-steps';

it('counts an agent that is offline as brought, and the unknown as not', () => {
  expect(
    stepsDone({
      address: undefined,
      files: undefined,
      connections: [
        { id: 'other-agents', state: 'offline' },
        { id: 'claude-code', state: 'unknown' },
        { id: 'github', state: 'not_connected' },
        { id: 'gitlab', state: 'unknown' },
      ],
    })
  ).toEqual({ address: false, storage: false, agents: true, code: false });
});

it('is done with an address, a file and a code host', () => {
  expect(
    stepsDone({
      address: 'anna',
      files: 1,
      connections: [{ id: 'gitlab', state: 'attention' }],
    })
  ).toEqual({ address: true, storage: true, agents: false, code: true });
});
