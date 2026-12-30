import { t } from '@app/lib/i18n';
import { toast } from '@core/component/Toast/Toast';

/** Says that a change was not saved, unless its request was called off. */
export function tellChangeFailed(
  signal: AbortSignal,
  text = t('roxAccount.changeFailed')
) {
  if (!signal.aborted) toast.failure(text);
}
