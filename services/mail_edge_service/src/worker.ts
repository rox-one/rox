import { mailboxAddress, mailboxName } from './address';
import { type DeliveryTarget, deliver } from './deliver';

export type Env = {
  /** The mail service's `POST /email/inbound/raw`. */
  INBOUND_URL: string;
  /** What to do with a name nobody owns. */
  UNKNOWN_NAMES: 'forward' | 'reject';
  /** Secret: the same value as the mail service's `ROX_INBOUND_HMAC_SECRET`. */
  INBOUND_HMAC_SECRET: string;
  /** Secret: the verified mailbox that receives the company's own mail. */
  FALLBACK_MAILBOX: string;
};

/** The part of Cloudflare's `ForwardableEmailMessage` used here. */
export type IncomingMail = {
  readonly from: string;
  readonly to: string;
  readonly raw: ReadableStream<Uint8Array>;
  readonly rawSize: number;
  setReject(reason: string): void;
  forward(recipient: string): Promise<unknown>;
};

type Outcome = 'delivered' | 'forwarded' | 'rejected';

/**
 * Decides where one letter goes. An error thrown here makes Cloudflare answer
 * the sender with a temporary failure, and the sender tries again. So a letter
 * for a person's mailbox never goes to the company's one because the mail
 * service was down.
 */
export async function receive(
  mail: IncomingMail,
  env: Env,
  fetch: DeliveryTarget['fetch'],
  requestId: string
): Promise<Outcome> {
  if (!env.FALLBACK_MAILBOX || !env.INBOUND_HMAC_SECRET || !env.INBOUND_URL) {
    throw new Error('worker is not configured');
  }

  // Decided without the mail service: the company's mail and the sign-in codes
  // of people invited by hand arrive even while the service is down.
  const name = mailboxName(mail.to);
  if (name === undefined) return forward(mail, env);

  const answer = await deliver(
    { url: env.INBOUND_URL, secret: env.INBOUND_HMAC_SECRET, fetch },
    {
      from: mail.from,
      to: mailboxAddress(name),
      source: await new Response(mail.raw).arrayBuffer(),
      requestId,
    }
  );

  switch (answer.kind) {
    case 'delivered':
      return 'delivered';
    case 'keeps-route':
      return forward(mail, env);
    case 'unknown':
      if (env.UNKNOWN_NAMES !== 'reject') return forward(mail, env);
      mail.setReject('No such address');
      return 'rejected';
    case 'refused':
      mail.setReject(
        answer.code === 'message_too_large'
          ? 'Message is too large'
          : 'This mailbox does not accept mail'
      );
      return 'rejected';
  }
}

async function forward(mail: IncomingMail, env: Env): Promise<Outcome> {
  await mail.forward(env.FALLBACK_MAILBOX);
  return 'forwarded';
}

export default {
  async email(mail: IncomingMail, env: Env): Promise<void> {
    const requestId = crypto.randomUUID();
    const started = Date.now();
    // No addresses here: the request id finds the letter in the mail service.
    const facts = { request_id: requestId, size_bytes: mail.rawSize };

    try {
      const outcome = await receive(
        mail,
        env,
        (url, init) => fetch(url, init),
        requestId
      );
      console.log({ ...facts, outcome, duration_ms: Date.now() - started });
    } catch (error) {
      console.error({
        ...facts,
        outcome: 'retry',
        error: error instanceof Error ? error.message : 'unknown error',
        duration_ms: Date.now() - started,
      });
      throw error;
    }
  },
};
