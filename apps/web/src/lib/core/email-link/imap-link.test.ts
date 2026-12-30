import { err, ok } from 'neverthrow';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  choose: vi.fn(),
  openImap: vi.fn(),
  start: vi.fn(),
  startOutlook: vi.fn(),
  startYandex: vi.fn(),
  fetchProviders: vi.fn(),
  authenticate: vi.fn(),
  provision: vi.fn(),
  finishYandex: vi.fn(),
  refetch: vi.fn(),
  success: vi.fn(),
  failure: vi.fn(),
  alert: vi.fn(),
  links: [] as { id: string; email_address: string; provider: string; rox_id?: string; imap_auth_mode?: unknown; removing?: boolean }[],
  linksLoaded: true,
  desktop: false,
  mobile: true,
  openDesktop: vi.fn(),
  paywall: vi.fn(),
}));

vi.mock('@app/constants/routerBase', () => ({
  ROUTER_BASE_CONCAT: '/app/',
  toBaseRelative: (value: string) => value.replace(/^\/app/, ''),
}));
vi.mock('@core/auth', () => ({ updateUserAuth: vi.fn() }));
vi.mock('@core/auth/native-auth', () => ({
  openDesktopAuthSession: mocks.openDesktop,
  createNativeAuthSession: () => ({
    callbackUrl: 'macro://android-auth/test-attempt',
    authenticate: mocks.authenticate,
  }),
}));
vi.mock('@core/component/Toast/Toast', () => ({
  toast: { success: mocks.success, failure: mocks.failure, alert: mocks.alert },
}));
vi.mock('@core/constant/PaywallState', () => ({
  PaywallKey: { MULTI_INBOX: 'multi-inbox' },
  usePaywallState: () => ({ showPaywall: mocks.paywall }),
}));
vi.mock('@core/mobile/isNativeMobilePlatform', () => ({
  isNativeMobilePlatform: () => mocks.mobile,
}));
vi.mock('@core/util/platform', () => ({
  isPlatform: () => mocks.desktop,
  isTauri: () => mocks.mobile || mocks.desktop,
}));
vi.mock('@core/util/webOrigin', () => ({
  getWebOrigin: () => 'https://dev.rox.one',
}));
vi.mock('@queries/auth', () => ({
  useInitGmailLink: () => ({ mutateAsync: mocks.start }),
}));
vi.mock('@queries/auth/account-scope', () => ({
  currentQueryAccount: () => ({ userId: 'test-user', session: 1 }),
  isCurrentQueryAccount: () => true,
}));
vi.mock('@queries/auth/outlook-link', () => ({
  useInitOutlookLink: () => ({ mutateAsync: mocks.startOutlook }),
  fetchEmailConnectionProviders: mocks.fetchProviders,
  prefetchEmailConnectionProviders: vi.fn(),
}));
vi.mock('@queries/auth/user-info', () => ({ invalidateUserInfo: vi.fn() }));
vi.mock('@queries/email/link', () => ({
  invalidateEmailLinks: vi.fn(),
  useEmailLinksQuery: () => ({
    refetch: mocks.refetch,
    isPending: !mocks.linksLoaded,
    data: mocks.linksLoaded ? { links: mocks.links } : undefined,
  }),
}));
vi.mock('@service-auth/client', () => ({
  authServiceClient: { initYandexLink: mocks.startYandex },
}));
vi.mock('@service-email/client', () => ({
  emailClient: { init: mocks.provision, finishYandexLink: mocks.finishYandex },
  ALREADY_INITIALIZED_CODE: 'ALREADY_INITIALIZED',
  INBOX_BEING_REMOVED_CODE: 'INBOX_BEING_REMOVED',
  INBOX_CHANGED_CODE: 'INBOX_CHANGED',
  INBOX_IDENTITY_CONFLICT_CODE: 'INBOX_IDENTITY_CONFLICT',
  NO_GMAIL_GRANT_CODE: 'NO_GMAIL_GRANT',
  SHARED_INBOX_CONFLICT_CODE: 'SHARED_INBOX_CONFLICT',
}));
vi.mock('./share-conflict', () => ({ requestShareInboxConfirmation: vi.fn() }));

vi.mock('./ProviderDialog', () => ({ selectEmailProvider: mocks.choose }));
vi.mock('./ImapConnectDialog', () => ({ openImapConnection: mocks.openImap }));
vi.mock('./sender-name', () => ({ profileSenderName: () => 'Test Person' }));

import { useAddInboxFlow } from './index';
import { consumeInboxLinkReturn } from './return-layout';

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  mocks.desktop = false;
  mocks.mobile = true;
  mocks.openDesktop.mockResolvedValue({ success: true });
  sessionStorage.clear();
  vi.stubGlobal('window', {
    location: {
      origin: 'http://tauri.localhost',
      pathname: '/app/home/~/settings/connections',
      search: '?view=all',
      hash: '#selection',
      href: 'http://tauri.localhost/app/home/~/settings/connections?view=all#selection',
    },
  });
  mocks.start.mockResolvedValue(
    ok({
      link_id: 'pending-link',
      authorization_url: 'https://accounts.google.com/authorize',
    })
  );
  mocks.fetchProviders.mockResolvedValue({ yandex: true });
  mocks.startYandex.mockResolvedValue(ok({
    link_id: 'yandex-link',
    authorization_url: 'https://oauth.yandex.com/authorize?state=state',
  }));
  mocks.authenticate.mockResolvedValue({ success: true });
  mocks.provision.mockResolvedValue(ok({ link_id: 'new-inbox' }));
  mocks.finishYandex.mockResolvedValue(ok({ linkId: 'activated-imap' }));
  mocks.refetch.mockImplementation(async () => ({
    data: { links: mocks.links },
    isSuccess: true,
  }));
  mocks.links = [];
  mocks.linksLoaded = true;
});

afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('IMAP setup that suggests OAuth', () => {
  beforeEach(() => {
    mocks.mobile = false;
    mocks.desktop = true;
  });

  it('uses the address returned by IMAP setup for the OAuth login hint', async () => {
    mocks.openImap.mockResolvedValueOnce({
      type: 'oauth',
      provider: 'GMAIL',
      emailAddress: 'entered@example.com',
    });

    await useAddInboxFlow()({
      provider: 'IMAP',
      emailAddress: 'initial@example.com',
    });

    expect(mocks.openDesktop).toHaveBeenCalledExactlyOnceWith(
      'https://accounts.google.com/authorize?login_hint=entered%40example.com'
    );
  });

  it('retains duplicate-inbox detection when IMAP suggests a provider', async () => {
    mocks.links = [
      {
        id: 'pending-link',
        email_address: 'entered@example.com',
        provider: 'GMAIL',
      },
    ];
    mocks.openImap.mockResolvedValueOnce({
      type: 'oauth',
      provider: 'GMAIL',
      emailAddress: 'entered@example.com',
    });

    await useAddInboxFlow()({ provider: 'IMAP' });

    expect(consumeInboxLinkReturn('pending-link')?.addition).toEqual({
      provider: 'GMAIL',
      connectedInboxes: [
        { id: 'pending-link', emailAddress: 'entered@example.com' },
      ],
    });
    expect(mocks.openDesktop).toHaveBeenCalledExactlyOnceWith(
      'https://accounts.google.com/authorize?login_hint=entered%40example.com'
    );
  });

  it('forwards prefilled address and autoDiscover to the IMAP connect dialog', async () => {
    mocks.openImap.mockResolvedValueOnce(undefined);

    await useAddInboxFlow()({
      provider: 'IMAP',
      emailAddress: 'verified@example.org',
      autoDiscover: true,
    });

    expect(mocks.openImap).toHaveBeenCalledExactlyOnceWith(
      null,
      'verified@example.org',
      undefined,
      'Test Person',
      true
    );
  });
});


describe('authoritative IMAP reconnect mode', () => {
  const link = (mode?: unknown, roxId = 'test-user') => ({
    id: 'existing-imap',
    email_address: 'person@yandex.ru',
    provider: 'IMAP',
    rox_id: roxId,
    ...(mode !== undefined ? { imap_auth_mode: mode } : {}),
  });

  it('reconnects an existing owner OAuth inbox via Yandex, not the password form', async () => {
    mocks.links = [link('YANDEX_OAUTH')];
    mocks.mobile = false;
    mocks.desktop = true;
    await useAddInboxFlow()({ provider: 'IMAP', reconnectLinkId: 'existing-imap' });
    expect(mocks.refetch).toHaveBeenCalledOnce();
    expect(mocks.startYandex).toHaveBeenCalledExactlyOnceWith(
      'https://dev.rox.one/app/inbox-link-return.html',
      { reconnectLinkId: 'existing-imap' }
    );
    expect(mocks.openImap).not.toHaveBeenCalled();
    expect(consumeInboxLinkReturn('yandex-link')?.provider).toBe('YANDEX');
  });

  it.each([undefined, 'PASSWORD'])(
    'preserves password reconnect for %s even with a Yandex address',
    async (mode) => {
      mocks.links = [link(mode)];
      mocks.openImap.mockResolvedValueOnce(undefined);
      await useAddInboxFlow()({ provider: 'IMAP', reconnectLinkId: 'existing-imap' });
      expect(mocks.openImap).toHaveBeenCalledExactlyOnceWith(
        null, 'person@yandex.ru', 'existing-imap', 'Test Person', undefined
      );
      expect(mocks.startYandex).not.toHaveBeenCalled();
    }
  );

  it('refuses disabled OAuth reconnect without offering a password downgrade', async () => {
    mocks.links = [link('YANDEX_OAUTH')];
    mocks.fetchProviders.mockResolvedValue({ yandex: false });
    await useAddInboxFlow()({ provider: 'IMAP', reconnectLinkId: 'existing-imap' });
    expect(mocks.startYandex).not.toHaveBeenCalled();
    expect(mocks.openImap).not.toHaveBeenCalled();
    expect(mocks.failure).toHaveBeenCalledOnce();
  });

  it.each([
    { links: [link('FUTURE_MODE')] },
    { links: [link('YANDEX_OAUTH', 'different-user')] },
    { links: [{ ...link('YANDEX_OAUTH'), removing: true }] },
    { links: [] },
  ])('refuses unconfirmed, removing, non-owned or unknown-mode reconnects', async ({ links }) => {
    mocks.links = links;
    await useAddInboxFlow()({ provider: 'IMAP', reconnectLinkId: 'existing-imap' });
    expect(mocks.startYandex).not.toHaveBeenCalled();
    expect(mocks.openImap).not.toHaveBeenCalled();
    expect(mocks.failure).toHaveBeenCalledOnce();
  });

  it('refuses to reconnect from a failed catalog refresh even with stale mode data', async () => {
    mocks.links = [link('YANDEX_OAUTH')];
    mocks.refetch.mockResolvedValueOnce({ data: { links: mocks.links }, isSuccess: false });
    await useAddInboxFlow()({ provider: 'IMAP', reconnectLinkId: 'existing-imap' });
    expect(mocks.startYandex).not.toHaveBeenCalled();
    expect(mocks.openImap).not.toHaveBeenCalled();
    expect(mocks.failure).toHaveBeenCalledOnce();
  });

  it('does not convert a password inbox via a caller-supplied Yandex mode', async () => {
    mocks.links = [link('PASSWORD')];
    await useAddInboxFlow()({ provider: 'YANDEX', reconnectLinkId: 'existing-imap' });
    expect(mocks.startYandex).not.toHaveBeenCalled();
    expect(mocks.openImap).not.toHaveBeenCalled();
    expect(mocks.failure).toHaveBeenCalledOnce();
  });
});

describe('Yandex OAuth connection', () => {
  it('opens the Yandex authorize URL without passing a Google login hint', async () => {
    mocks.mobile = false;
    mocks.desktop = true;
    await useAddInboxFlow()({ provider: 'YANDEX', emailAddress: 'person@example.com' });
    expect(mocks.startYandex).toHaveBeenCalledExactlyOnceWith(
      'https://dev.rox.one/app/inbox-link-return.html',
      { reconnectLinkId: undefined }
    );
    expect(mocks.openDesktop).toHaveBeenCalledExactlyOnceWith(
      'https://oauth.yandex.com/authorize?state=state'
    );
    expect(consumeInboxLinkReturn('yandex-link')?.provider).toBe('YANDEX');
    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.startOutlook).not.toHaveBeenCalled();
    expect(mocks.provision).not.toHaveBeenCalled();
  });

  it('does not start OAuth for an older or disabled server', async () => {
    mocks.fetchProviders.mockResolvedValue({});
    await useAddInboxFlow()({ provider: 'YANDEX' });
    expect(mocks.startYandex).not.toHaveBeenCalled();
    expect(mocks.authenticate).not.toHaveBeenCalled();
    expect(mocks.failure).toHaveBeenCalledOnce();
  });

  it('does not start a Yandex mail-only connection for calendar', async () => {
    await useAddInboxFlow()({ provider: 'YANDEX', scopes: 'calendar' });
    expect(mocks.startYandex).not.toHaveBeenCalled();
  });

  it('does not provision or claim success for a tokenless native return', async () => {
    await useAddInboxFlow()({ provider: 'YANDEX' });
    expect(mocks.authenticate).toHaveBeenCalledOnce();
    expect(mocks.alert).toHaveBeenCalledOnce();
    expect(mocks.provision).not.toHaveBeenCalled();
    expect(mocks.success).not.toHaveBeenCalled();
  });

  it('activates only through the dedicated Yandex completion path with a proof', async () => {
    mocks.authenticate.mockResolvedValue({ success: true, token: 'completion-token' });
    await useAddInboxFlow()({ provider: 'YANDEX' });
    expect(mocks.finishYandex).toHaveBeenCalledExactlyOnceWith({
      requestId: 'yandex-link',
      completionToken: 'completion-token',
    });
    expect(mocks.provision).not.toHaveBeenCalled();
    expect(mocks.success).toHaveBeenCalledOnce();
  });

  it('replays a transient Yandex finish failure once with the identical proof', async () => {
    mocks.authenticate.mockResolvedValue({ success: true, token: 'completion-token' });
    mocks.finishYandex.mockResolvedValueOnce(err([{ code: 'connection_unavailable' }]));
    await useAddInboxFlow()({ provider: 'YANDEX' });
    expect(mocks.finishYandex).toHaveBeenCalledTimes(2);
    expect(mocks.finishYandex.mock.calls[0]).toEqual(mocks.finishYandex.mock.calls[1]);
    expect(mocks.provision).not.toHaveBeenCalled();
    expect(mocks.success).toHaveBeenCalledOnce();
  });

  it.each(['connection_changed', 'disabled', 'person_required', 'payment_required'] as const)(
    'does not claim activation for a finish refusal %s',
    async (code) => {
      mocks.authenticate.mockResolvedValue({ success: true, token: 'completion-token' });
      mocks.finishYandex.mockResolvedValue(err([{ code }]));
      await useAddInboxFlow()({ provider: 'YANDEX' });
      expect(mocks.finishYandex).toHaveBeenCalledOnce();
      expect(mocks.provision).not.toHaveBeenCalled();
      expect(mocks.success).not.toHaveBeenCalled();
      if (code === 'payment_required') expect(mocks.paywall).toHaveBeenCalledOnce();
      else expect(mocks.failure).toHaveBeenCalledOnce();
    }
  );

  it('refuses an unsafe provider authorization URL', async () => {
    mocks.startYandex.mockResolvedValue(ok({
      link_id: 'yandex-link',
      authorization_url: 'https://oauth.yandex.com.evil.test/authorize',
    }));
    await useAddInboxFlow()({ provider: 'YANDEX' });
    expect(mocks.authenticate).not.toHaveBeenCalled();
    expect(mocks.provision).not.toHaveBeenCalled();
    expect(mocks.failure).toHaveBeenCalledOnce();
  });

  it.each(['NOT_FOUND', 'TOO_MANY_PENDING_LINKS', 'PAYMENT_REQUIRED'])(
    'handles %s without starting consent or claiming success',
    async (code) => {
      mocks.startYandex.mockResolvedValue(err([{ code, message: 'refused' }]));
      await useAddInboxFlow()({ provider: 'YANDEX' });
      expect(mocks.authenticate).not.toHaveBeenCalled();
      expect(mocks.provision).not.toHaveBeenCalled();
      expect(mocks.success).not.toHaveBeenCalled();
      if (code === 'PAYMENT_REQUIRED') expect(mocks.paywall).toHaveBeenCalledOnce();
      else expect(mocks.failure).toHaveBeenCalledOnce();
    }
  );
});
