/** What the mail service did with a letter, or wants done with it. */
export type Answer =
  | { kind: 'delivered' }
  | { kind: 'keeps-route' }
  | { kind: 'unknown' }
  | { kind: 'refused'; code: string };

export type DeliveryTarget = {
  url: string;
  secret: string;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
};

export type Letter = {
  from: string;
  to: string;
  source: ArrayBuffer;
  /** The mail service records it on the request's span. */
  requestId: string;
};

const ATTEMPTS = 2;
/**
 * Room for the largest letter (25 MB took about 25 s), and less than the 125 s
 * after which Cloudflare's proxy gives up on the mail service itself.
 */
const ATTEMPT_TIMEOUT_MS = 100_000;

/** Must equal `SIGNATURE_CONTEXT` in email_service's `inbound/raw.rs`. */
const SIGNATURE_CONTEXT = 'rox-inbound-raw-v1\n';

/**
 * Hands the letter to the mail service. Throws when the service gave no answer
 * of its own: the caller must then let the sender try again, never guess.
 */
export async function deliver(
  target: DeliveryTarget,
  letter: Letter
): Promise<Answer> {
  const envelope = await encodeEnvelope(letter);
  let failure: unknown;

  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    try {
      return await submit(target, letter, envelope);
    } catch (error) {
      failure = error;
      // The service may still be working on it: sending the whole letter again
      // at once only adds load. The sender comes back later.
      if (isTimeout(error)) break;
    }
  }
  throw failure;
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && error.name === 'TimeoutError';
}

async function submit(
  target: DeliveryTarget,
  letter: Letter,
  envelope: string
): Promise<Answer> {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const response = await target.fetch(target.url, {
    method: 'POST',
    headers: {
      'content-type': 'message/rfc822',
      'x-rox-inbound-envelope': envelope,
      'x-rox-inbound-timestamp': timestamp,
      'x-rox-inbound-signature': await sign(
        target.secret,
        `${timestamp}.${SIGNATURE_CONTEXT}${envelope}`
      ),
      'x-request-id': letter.requestId,
    },
    body: letter.source,
    redirect: 'manual',
    signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
  });

  const body: unknown = await response.json().catch(() => undefined);
  if (response.ok && field(body, 'accepted') === true) {
    return { kind: 'delivered' };
  }

  const code = field(body, 'code');
  switch (code) {
    case 'unknown_recipient':
      return { kind: 'unknown' };
    case 'address_keeps_route':
    // The address can't be anybody's: it breaks the rules for names.
    case 'catch_all_forbidden':
      return { kind: 'keeps-route' };
    case 'recipient_blocked':
    case 'message_too_large':
      return { kind: 'refused', code };
    default:
      throw new Error(
        `mail service answered ${response.status} (${typeof code === 'string' ? code : 'no code'})`
      );
  }
}

function field(body: unknown, name: string): unknown {
  if (typeof body !== 'object' || body === null) return undefined;
  return Reflect.get(body, name);
}

async function encodeEnvelope(letter: Letter): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', letter.source);
  const json = JSON.stringify({
    from: letter.from,
    to: letter.to,
    sha256: hex(digest),
  });
  // An address may hold any Unicode text, a header only ASCII.
  const bytes = new TextEncoder().encode(json);
  return btoa(String.fromCharCode(...bytes));
}

async function sign(secret: string, text: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(text)));
}

function hex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}
