import { describe, expect, spyOn, test } from 'bun:test';
import { createHash, createHmac } from 'node:crypto';
import { type Env, type IncomingMail, receive } from '../src/worker';

const FALLBACK = 'company@example.com';
const REQUEST = 'request-1';
const env: Env = {
  INBOUND_URL: 'https://mail.example.com/email/inbound/raw',
  UNKNOWN_NAMES: 'forward',
  INBOUND_HMAC_SECRET: 'test-secret',
  FALLBACK_MAILBOX: FALLBACK,
};

function letter(to: string, source = 'Subject: hi\r\n\r\ntext') {
  const forwarded: string[] = [];
  const rejected: string[] = [];
  const mail: IncomingMail = {
    from: 'sender@example.com',
    to,
    raw: new Blob([source]).stream(),
    rawSize: source.length,
    setReject: (reason) => void rejected.push(reason),
    forward: async (recipient) => void forwarded.push(recipient),
  };
  return { mail, forwarded, rejected };
}

function service(...answers: Array<Response | Error>) {
  const requests: Array<{ url: string; init: RequestInit }> = [];
  const fetch = async (url: string, init: RequestInit) => {
    requests.push({ url, init });
    const answer = answers.shift();
    if (!answer) throw new Error('unexpected request');
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return { requests, fetch };
}

const accepted = () => Response.json({ accepted: true, deduplicated: false });
const refusal = (status: number, code: string) =>
  Response.json({ message: 'no', code }, { status });

describe('mail that keeps its route', () => {
  test.each([
    'support@rox.one',
    'Privacy@ROX.one',
    'postmaster+x@rox.one',
    'hi@rox.one',
    'q@rox.one',
    '+tag@rox.one',
    'maria@other.example',
    'not-an-address',
  ])('%s is forwarded without asking the service', async (to) => {
    const { mail, forwarded } = letter(to);
    const { requests, fetch } = service();
    expect(await receive(mail, env, fetch, REQUEST)).toBe('forwarded');
    expect(forwarded).toEqual([FALLBACK]);
    expect(requests).toHaveLength(0);
  });

  test.each([
    [404, 'unknown_recipient'],
    [404, 'address_keeps_route'],
    [403, 'catch_all_forbidden'],
  ])('%d %s is forwarded', async (status, code) => {
    const { mail, forwarded, rejected } = letter('maria@rox.one');
    const { fetch } = service(refusal(status, code));
    expect(await receive(mail, env, fetch, REQUEST)).toBe('forwarded');
    expect(forwarded).toEqual([FALLBACK]);
    expect(rejected).toEqual([]);
  });
});

test('a letter reaches the service unchanged, signed, without its tag', async () => {
  const source =
    'Subject: caf\u00e9\r\n\r\n\u041f\u0440\u0438\u0432\u0435\u0442';
  const { mail, forwarded, rejected } = letter('Maria.K+shop@rox.one', source);
  const { requests, fetch } = service(accepted());

  expect(await receive(mail, env, fetch, REQUEST)).toBe('delivered');
  expect(forwarded).toEqual([]);
  expect(rejected).toEqual([]);

  const headers = new Headers(requests[0]?.init.headers);
  const envelope = headers.get('x-rox-inbound-envelope') ?? '';
  expect(JSON.parse(Buffer.from(envelope, 'base64').toString())).toEqual({
    from: 'sender@example.com',
    to: 'maria.k@rox.one',
    sha256: createHash('sha256').update(source).digest('hex'),
  });
  const timestamp = headers.get('x-rox-inbound-timestamp');
  expect(headers.get('x-rox-inbound-signature')).toBe(
    createHmac('sha256', 'test-secret')
      .update(`${timestamp}.rox-inbound-raw-v1\n${envelope}`)
      .digest('hex')
  );
  expect(headers.get('x-request-id')).toBe(REQUEST);
  expect(await new Response(requests[0]?.init.body).text()).toBe(source);
});

describe("a person's letter while the service is failing", () => {
  test.each([
    ['a gateway page', () => new Response('<h1>404</h1>', { status: 404 })],
    ['a gateway page with 200', () => new Response('<h1>hello</h1>')],
    ['a storage error', () => refusal(500, 'storage_unavailable')],
    ['a mailbox not ready', () => refusal(403, 'recipient_not_ready')],
    ['a wrong secret', () => refusal(401, 'invalid_signature')],
    ['no connection', () => new Error('connection refused')],
  ])('%s makes the sender try again', async (_, answer) => {
    const { mail, forwarded, rejected } = letter('maria@rox.one');
    const { requests, fetch } = service(answer(), answer());
    await expect(receive(mail, env, fetch, REQUEST)).rejects.toThrow();
    expect(requests).toHaveLength(2);
    expect(forwarded).toEqual([]);
    expect(rejected).toEqual([]);
  });

  test('a timeout is left to the sender, not repeated at once', async () => {
    const { mail, forwarded, rejected } = letter('maria@rox.one');
    const { requests, fetch } = service(
      new DOMException('The operation timed out.', 'TimeoutError'),
      accepted()
    );
    await expect(receive(mail, env, fetch, REQUEST)).rejects.toThrow();
    expect(requests).toHaveLength(1);
    expect(forwarded).toEqual([]);
    expect(rejected).toEqual([]);
  });

  test('the service gets time for the largest letter', async () => {
    const timeout = spyOn(AbortSignal, 'timeout');
    try {
      const { mail } = letter('maria@rox.one');
      await receive(mail, env, service(accepted()).fetch, REQUEST);
      const [limit = 0] = timeout.mock.calls[0] ?? [];
      // A 25 MB letter took about 25 s; Cloudflare's proxy stops at 125 s.
      expect(limit).toBeGreaterThanOrEqual(75_000);
      expect(limit).toBeLessThan(125_000);
    } finally {
      timeout.mockRestore();
    }
  });

  test('is delivered when the second attempt succeeds', async () => {
    const { mail } = letter('maria@rox.one');
    const { fetch } = service(new Error('connection reset'), accepted());
    expect(await receive(mail, env, fetch, REQUEST)).toBe('delivered');
  });
});

test.each([
  [403, 'recipient_blocked'],
  [413, 'message_too_large'],
])('%d %s is refused for good', async (status, code) => {
  const { mail, forwarded, rejected } = letter('maria@rox.one');
  const { fetch } = service(refusal(status, code));
  expect(await receive(mail, env, fetch, REQUEST)).toBe('rejected');
  expect(rejected).toHaveLength(1);
  expect(forwarded).toEqual([]);
});

test('an unknown name is refused once the setting says so', async () => {
  const { mail, forwarded, rejected } = letter('nobody-here@rox.one');
  const { fetch } = service(refusal(404, 'unknown_recipient'));
  const strict: Env = { ...env, UNKNOWN_NAMES: 'reject' };
  expect(await receive(mail, strict, fetch, REQUEST)).toBe('rejected');
  expect(rejected).toEqual(['No such address']);
  expect(forwarded).toEqual([]);
});

test('without its secrets the worker takes no letter', async () => {
  const { mail, forwarded } = letter('support@rox.one');
  const { fetch } = service();
  const unset: Env = { ...env, INBOUND_HMAC_SECRET: '' };
  await expect(receive(mail, unset, fetch, REQUEST)).rejects.toThrow(
    'not configured'
  );
  expect(forwarded).toEqual([]);
});
