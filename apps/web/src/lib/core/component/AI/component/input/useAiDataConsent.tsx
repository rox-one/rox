import { t } from '@app/lib/i18n';
import { useAiDataConsent } from '@core/context/user';
import CloseIcon from '@icon/system/regular/x.svg';
import { invalidateUserInfo } from '@queries/auth/user-info';
import { authServiceClient } from '@service-auth/client';
import { Button, Dialog, Surface } from '@ui';
import { createSignal } from 'solid-js';

export function useAiDataConsentGate() {
  const hasConsent = useAiDataConsent();
  const [open, setOpen] = createSignal(false);

  let storedCallback: (() => void) | undefined;

  function requestConsent(onAccept: () => void) {
    storedCallback = onAccept;
    setOpen(true);
  }

  async function grantConsent() {
    await authServiceClient.patchAiConsent({ aiDataConsent: true });
    await invalidateUserInfo();
    setOpen(false);
    const cb = storedCallback;
    storedCallback = undefined;
    cb?.();
  }

  function denyConsent() {
    setOpen(false);
    storedCallback = undefined;
  }

  function ConsentDialog() {
    return (
      <Dialog
        open={open()}
        onOpenChange={(isOpen) => !isOpen && denyConsent()}
        class="w-120"
      >
        <Surface depth={2} class="rounded-xl">
          <div class="*:max-h-[75vh]">
            <div class="flex flex-row items-center justify-between px-2 h-10 gap-2 border-b border-b-edge-muted">
              <div class="flex flex-row items-center gap-2">
                <Dialog.CloseButton>
                  <Button
                    aria-label={t('common.close')}
                    tooltip={t('common.close')}
                    variant="ghost"
                    size="icon-sm"
                  >
                    <CloseIcon class="size-3.5 touch:size-6 shrink-0 pointer-events-none" />
                  </Button>
                </Dialog.CloseButton>
                <Dialog.Title>{t('fileViewers.aiDataTitle')}</Dialog.Title>
              </div>
            </div>
            <div class="p-3">
              <p class="text-ink-muted text-sm">
                {t('fileViewers.aiDataText')}
              </p>
              <div class="flex justify-end mt-4 gap-2">
                <Button variant="ghost" onClick={denyConsent}>
                  {t('common.cancel')}
                </Button>
                <Button variant="secondary" onClick={grantConsent}>
                  {t('fileViewers.aiDataAccept')}
                </Button>
              </div>
            </div>
          </div>
        </Surface>
      </Dialog>
    );
  }

  return {
    hasConsent,
    requestConsent,
    ConsentDialog,
  };
}
