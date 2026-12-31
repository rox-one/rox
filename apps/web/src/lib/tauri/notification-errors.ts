import { t } from '@app/lib/i18n';
// Keep the existing class name for callers; both desktop senders use this error.
export class MacOSNotificationUpdateRequiredError extends Error {
  constructor(cause: unknown) {
    super(t('appMessages.notificationsNeedUpdate'), { cause });
    this.name = 'MacOSNotificationUpdateRequiredError';
  }
}
