import { createQueryKeys } from '@lukemorales/query-key-factory';

export const livingProfileKeys = createQueryKeys('livingProfile', {
  state: null,
  facts: null,
  fact: (factId: string) => [factId],
});
