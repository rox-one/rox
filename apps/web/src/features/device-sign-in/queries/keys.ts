import { createQueryKeys } from '@lukemorales/query-key-factory';

export const deviceSignInKeys = createQueryKeys('deviceSignIn', {
  waiting: (userId: string) => [userId],
});
