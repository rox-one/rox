import { throwOnErr } from '@core/util/result';
import {
  assertQueryAccount,
  type QueryAccount,
} from '@queries/auth/account-scope';
import { dssFetch } from '@service-storage/client';
import type { PasswordPersonalVault } from '@service-storage/generated/schemas/passwordPersonalVault';
import { useQuery } from '@tanstack/solid-query';
import type { Accessor } from 'solid-js';
import { passwordKeys } from './keys';

/**
 * The scope of the viewer's personal vault. Only the server knows it: it stays
 * the same when the account's id changes.
 */
export function usePersonalVaultQuery(
  account: Accessor<QueryAccount | undefined>,
  enabled: Accessor<boolean>
) {
  return useQuery(() => {
    const viewer = account();
    return {
      queryKey: passwordKeys.personalVault(
        viewer ? `${viewer.userId}:${viewer.session}` : ''
      ).queryKey,
      queryFn: async ({ signal }) => {
        const vault = await throwOnErr(() =>
          dssFetch<PasswordPersonalVault>('/passwords/personal-vault', {
            signal,
          })
        );
        assertQueryAccount(viewer);
        return vault.team;
      },
      enabled: !!viewer && enabled(),
      staleTime: Number.POSITIVE_INFINITY,
    };
  });
}
