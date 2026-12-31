import { type TranslationKey, t } from '@app/lib/i18n';

/**
 * Why a queued send is waiting. The English text is what the queue stores, on
 * this device and in rows older builds wrote, so it never follows the language.
 */
export const DISPATCH_NOTICE = {
  reconnect: 'Reconnect your email account, then check status to resume.',
  review: 'Review this message before sending again.',
  offline: 'Waiting for a connection.',
  unconfirmed: 'Waiting to confirm server acceptance.',
} as const;

const NOTICE_KEYS: Partial<Record<string, TranslationKey>> = {
  [DISPATCH_NOTICE.reconnect]: 'appMessages.sendReconnect',
  [DISPATCH_NOTICE.review]: 'appMessages.sendReview',
  [DISPATCH_NOTICE.offline]: 'appMessages.sendWaitingConnection',
  [DISPATCH_NOTICE.unconfirmed]: 'appMessages.sendWaitingServer',
};

/** A stored notice in the interface language; other texts stay as stored. */
export function dispatchNoticeText(
  stored: string | undefined
): string | undefined {
  const key = stored && NOTICE_KEYS[stored];
  return key ? t(key) : stored;
}
