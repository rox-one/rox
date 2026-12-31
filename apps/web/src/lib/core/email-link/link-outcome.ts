import { t } from '@app/lib/i18n';
import { toast } from '@core/component/Toast/Toast';

/**
 * Where a plain add started: its provider and the inboxes already connected.
 * The provider's account chooser can hand back one of those accounts (for
 * example a Google Workspace user signed in under a secondary domain); init
 * then succeeds with the existing inbox and adds nothing, so only this
 * snapshot tells that apart from a new connection.
 */
export type InboxAddition = {
  provider: 'GMAIL' | 'OUTLOOK' | 'YANDEX';
  connectedInboxes: { id: string; emailAddress: string }[];
};

function chooseAnotherAccountHint(provider?: InboxAddition['provider']) {
  if (provider === 'GMAIL') return t('inboxLink.anotherGoogle');
  if (provider === 'OUTLOOK') return t('inboxLink.anotherMicrosoft');
  return t('inboxLink.anotherAccount');
}

export function announceAlreadyConnected(
  provider?: InboxAddition['provider'],
  emailAddress?: string
) {
  toast.alert(
    emailAddress
      ? t('inboxLink.addressConnected', { email: emailAddress })
      : t('inboxLink.alreadyConnected'),
    { subtext: chooseAnotherAccountHint(provider) }
  );
}

/** Announces a successful init and returns its analytics outcome. */
export function announceLinkedInbox(
  linkId: string,
  addition: InboxAddition | undefined
): 'connected' | 'already_connected' {
  const existing = addition?.connectedInboxes.find(
    (inbox) => inbox.id === linkId
  );
  if (addition && existing) {
    announceAlreadyConnected(addition.provider, existing.emailAddress);
    return 'already_connected';
  }
  toast.success(t('inboxLink.connected'));
  return 'connected';
}

export function announceConsentCancelled() {
  toast.alert(t('inboxLink.notConnected'), {
    subtext: t('inboxLink.cancelled'),
  });
}
