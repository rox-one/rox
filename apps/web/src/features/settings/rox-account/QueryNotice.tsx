import { t } from '@app/lib/i18n';
import { Button } from '@ui';
import { SettingsCard } from '../primitives';

/** A failed load of account data, with its reference code and a retry. */
export function QueryNotice(props: {
  error: { message: string; referenceCode: string };
  onRetry: () => void;
}) {
  return (
    <SettingsCard>
      <div class="flex flex-col gap-3 p-4" role="alert">
        <div class="text-sm font-medium text-failure">
          {t('roxAccount.statusError')}: {props.error.message}
        </div>
        <div class="text-xs text-ink-muted">
          {t('roxAccount.referenceCodeLabel', {
            code: props.error.referenceCode,
          })}
        </div>
        <div>
          <Button variant="secondary" size="sm" onClick={() => props.onRetry()}>
            {t('roxAccount.retrySafe')}
          </Button>
        </div>
      </div>
    </SettingsCard>
  );
}
