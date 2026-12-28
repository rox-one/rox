/**
 * @vitest-environment jsdom
 */

import { ThrownResultError } from '@core/util/result';
import type { UserInfoData } from '@queries/auth/user-info';
import { QueryClient, useQuery } from '@tanstack/solid-query';
import { createRoot, createSignal } from 'solid-js';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createSteadyIsAuthenticated, deriveIsAuthenticated } from './user';

vi.mock('@queries/auth/user-info', () => ({
  useUserInfoQuery: vi.fn(),
}));

type QueryState = Parameters<typeof deriveIsAuthenticated>[0];

function queryState(overrides: Partial<QueryState>): QueryState {
  return {
    isLoading: false,
    isError: false,
    error: null,
    data: undefined,
    ...overrides,
  } as QueryState;
}

function thrownError(code: string) {
  return new ThrownResultError([{ code, message: '' }]);
}

const authenticated = { authenticated: true } as UserInfoData;

describe('deriveIsAuthenticated', () => {
  test('loading with no data is unknown', () => {
    expect(deriveIsAuthenticated(queryState({ isLoading: true }))).toBe(
      undefined
    );
  });

  test('a 401 with no data is signed out', () => {
    expect(
      deriveIsAuthenticated(
        queryState({ isError: true, error: thrownError('UNAUTHORIZED') })
      )
    ).toBe(false);
  });

  test('a 401 wins over retained data', () => {
    expect(
      deriveIsAuthenticated(
        queryState({
          isError: true,
          error: thrownError('UNAUTHORIZED'),
          data: authenticated,
        })
      )
    ).toBe(false);
  });

  test('a transient failure with no data is unknown', () => {
    expect(
      deriveIsAuthenticated(
        queryState({ isError: true, error: thrownError('NETWORK_ERROR') })
      )
    ).toBe(undefined);
  });

  test('retained data survives a failed background refetch', () => {
    // An offline cold start restores user-info from cache, then the mount
    // refetch fails; last-known auth state must win over the transient error.
    expect(
      deriveIsAuthenticated(
        queryState({
          isError: true,
          error: thrownError('NETWORK_ERROR'),
          data: authenticated,
        })
      )
    ).toBe(true);
  });

  test('a successful unauthenticated response is signed out', () => {
    expect(
      deriveIsAuthenticated(
        queryState({ data: { authenticated: false } as UserInfoData })
      )
    ).toBe(false);
  });

  test('settled with no data and no error is signed out', () => {
    expect(deriveIsAuthenticated(queryState({}))).toBe(false);
  });
});

describe('createSteadyIsAuthenticated', () => {
  let dispose = () => {};
  afterEach(() => dispose());

  /** The account query as the app runs it, with answers given by hand. */
  function setup() {
    const answers: PromiseWithResolvers<UserInfoData>[] = [];
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const [signingIn, setSigningIn] = createSignal(false);
    const isAuthenticated = createRoot((stop) => {
      dispose = stop;
      return createSteadyIsAuthenticated(
        useQuery(
          () => ({
            queryKey: ['account'],
            queryFn: () => {
              const answer = Promise.withResolvers<UserInfoData>();
              answers.push(answer);
              return answer.promise;
            },
          }),
          () => client
        ),
        signingIn
      );
    });
    const askAgain = () => client.refetchQueries();
    return { answers, isAuthenticated, askAgain, setSigningIn };
  }

  async function signedOut() {
    const page = setup();
    expect(page.isAuthenticated()).toBe(undefined);
    page.answers[0].reject(thrownError('UNAUTHORIZED'));
    await vi.waitFor(() => expect(page.isAuthenticated()).toBe(false));
    return page;
  }

  test('stays signed out while a repeated request has no answer', async () => {
    const { answers, isAuthenticated, askAgain } = await signedOut();
    const answered = askAgain();
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    expect(isAuthenticated()).toBe(false);
    answers[1].reject(thrownError('NETWORK_ERROR'));
    await answered;
    expect(isAuthenticated()).toBe(false);
  });

  test('takes an account the repeated request finds', async () => {
    const { answers, isAuthenticated, askAgain } = await signedOut();
    const answered = askAgain();
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[1].resolve(authenticated);
    await answered;
    expect(isAuthenticated()).toBe(true);
  });

  test('is unknown while a sign-in loads its account', async () => {
    const { answers, isAuthenticated, askAgain, setSigningIn } =
      await signedOut();
    setSigningIn(true);
    expect(isAuthenticated()).toBe(false);
    const answered = askAgain();
    await vi.waitFor(() => expect(isAuthenticated()).toBe(undefined));
    answers[1].resolve(authenticated);
    await answered;
    expect(isAuthenticated()).toBe(true);
  });
});
