import {
  beginSsoAttempt,
  forgetSsoAttempts,
  isOwnSsoAttempt,
} from '@core/auth/sso-attempt';
import { err, ok } from 'neverthrow';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sessionLogin = vi.hoisted(() => vi.fn());
vi.mock('@service-auth/client', () => ({
  authServiceClient: { sessionLogin },
}));

const platformFetch = vi.hoisted(() => vi.fn());
vi.mock('@core/util/platformFetch', () => ({ platformFetch }));

import { exchangeSessionCode, sendEmailCode } from './auth-requests';

describe('exchangeSessionCode', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    forgetSsoAttempts();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    sessionLogin.mockResolvedValue(ok(undefined));
  });

  it('redeems the code of a sign-in started here, once', async () => {
    const attempt = beginSsoAttempt();

    expect(await exchangeSessionCode('code-1', attempt)).toBe(true);
    expect(sessionLogin).toHaveBeenCalledWith({ session_code: 'code-1' });

    expect(await exchangeSessionCode('code-2', attempt)).toBe(false);
    expect(sessionLogin).toHaveBeenCalledOnce();
  });

  it.each([undefined, '', 'started-elsewhere'])(
    'leaves a code alone when the attempt is %o',
    async (attempt) => {
      beginSsoAttempt();
      expect(await exchangeSessionCode('code-1', attempt)).toBe(false);
      expect(sessionLogin).not.toHaveBeenCalled();
    }
  );

  it('keeps the attempt when the service does not answer', async () => {
    const attempt = beginSsoAttempt();
    sessionLogin.mockResolvedValue(err([{ code: 'NETWORK_ERROR' }]));

    expect(await exchangeSessionCode('code-1', attempt)).toBe(false);
    expect(isOwnSsoAttempt(attempt)).toBe(true);
  });
});

describe('sendEmailCode', () => {
  const send = (status: number, body: string) => {
    platformFetch.mockResolvedValue(new Response(body, { status }));
    return sendEmailCode({
      email: 'ada@example.com',
      handle: 'ada',
      isAgent: false,
    });
  };

  it('tells a taken address apart from other refusals', async () => {
    expect(await send(409, 'handle is already taken')).toEqual({
      t: 'handle-taken',
    });
    expect(await send(409, 'something else')).toMatchObject({
      t: 'failed',
      status: 409,
    });
    expect(await send(400, 'handle is required')).toEqual({
      t: 'handle-required',
    });
  });
});
