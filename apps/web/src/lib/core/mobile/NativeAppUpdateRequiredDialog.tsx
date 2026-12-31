import { t } from '@app/lib/i18n';
import { fireAndForget } from '@core/util/fireAndForget';
import { getNativeMobilePlatform } from '@core/util/platform';
import { Button, Dialog, Surface } from '@ui';
import { createSignal, Show } from 'solid-js';
import { openNativeUpdateLink, storeListingUrl } from './native-update-link';

export function NativeAppUpdateRequiredDialog(props: {
  open: boolean;
  onClose: () => void;
  description?: string;
  onRestart?: () => void;
}) {
  const platform = getNativeMobilePlatform();
  const inStore = platform !== undefined && !!storeListingUrl(platform);
  const [linkFailed, setLinkFailed] = createSignal(false);
  const [opening, setOpening] = createSignal(false);
  async function openStore() {
    if (!platform || opening()) return;
    setOpening(true);
    setLinkFailed(!(await openNativeUpdateLink(platform)));
    setOpening(false);
  }
  const title = () => t('appMessages.updateRequired');
  const description = () => t('appMessages.updateRequiredDetail');

  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
      class="w-[90%] max-w-120"
      position="center"
    >
      <Surface depth={2}>
        <div class="flex flex-col gap-4 px-4 py-5">
          <div class="flex flex-col gap-2">
            <Dialog.Title class="text-lg font-semibold text-ink">
              {title()}
            </Dialog.Title>
            <Dialog.Description class="text-sm leading-5 text-ink-extra-muted">
              {props.description ?? description()}
            </Dialog.Description>
          </div>
          <Show when={inStore}>
            <p class="text-sm text-ink-extra-muted">
              {t('uiControls.updateStoreHint')}
            </p>
          </Show>
          <Show when={linkFailed()}>
            <p role="alert" class="text-sm text-ink">
              {t('uiControls.updateStoreFailed')}
            </p>
          </Show>
          <div class="flex justify-end gap-2">
            <Show when={inStore}>
              <Button
                variant="secondary"
                size="sm"
                disabled={opening()}
                onClick={() => fireAndForget(openStore(), 'native-update-link')}
              >
                {t('uiControls.updateApp')}
              </Button>
            </Show>
            <Show when={props.onRestart}>
              <Button
                variant="primary"
                size="sm"
                onClick={() => props.onRestart?.()}
              >
                {t('uiControls.restartToUpdate')}
              </Button>
            </Show>
            <Button onClick={props.onClose} variant="secondary" size="sm">
              {t('uiControls.ok')}
            </Button>
          </div>
        </div>
      </Surface>
    </Dialog>
  );
}
