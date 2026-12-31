import { t } from '@app/lib/i18n';
import { toast } from '@core/component/Toast/Toast';
import LinkIcon from '@icon/system/regular/link.svg';
import { Button, CopyButton, Dialog, Panel } from '@ui';
import { Show } from 'solid-js';

/**
 * Shown when a Microsoft 365 tenant lets only an administrator consent to
 * Macro's permissions. The user cannot finish on their own: they copy the
 * tenant-wide approval link for IT, or connect a different account instead.
 */
export function AdminConsentRequiredDialog(props: {
  open: boolean;
  /** Tenant-wide approval link; absent while loading or when Outlook is off. */
  adminConsentUrl: string | undefined;
  onConnectDifferentAccount: () => void;
  onClose: () => void;
}) {
  // The button confirms the copy in place; the next step is in the dialog.
  const copyApprovalLink = async () => {
    const url = props.adminConsentUrl;
    if (!url) return false;
    try {
      await navigator.clipboard.writeText(url);
      return true;
    } catch {
      toast.failure(t('smallPages.linkNotCopied'));
      return false;
    }
  };

  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
      position="center"
      class="w-120 max-w-[calc(100vw-2rem)]"
    >
      <Panel depth={2} class="rounded-xl">
        <Panel.Header class="px-6">
          <Dialog.Title class="text-ink text-sm font-semibold">
            {t('smallPages.adminApproval')}
          </Dialog.Title>
        </Panel.Header>
        <Panel.Body class="p-6 font-sans flex flex-col gap-3">
          <Dialog.Description class="text-ink-muted text-sm/tight font-normal">
            {t('smallPages.adminApprovalNote')}
          </Dialog.Description>
          <Show when={props.adminConsentUrl === undefined}>
            <p class="text-ink-muted text-sm">
              {t('smallPages.approvalUnavailable')}
            </p>
          </Show>
          <div class="pt-3 flex flex-col-reverse sm:flex-row sm:justify-end sm:items-center gap-3">
            <Button
              variant="ghost"
              onClick={() => props.onConnectDifferentAccount()}
            >
              {t('smallPages.connectOther')}
            </Button>
            <CopyButton
              variant="secondary"
              disabled={props.adminConsentUrl === undefined}
              onClick={copyApprovalLink}
              icon={<LinkIcon class="size-4" />}
            >
              {t('smallPages.copyApproval')}
            </CopyButton>
          </div>
        </Panel.Body>
      </Panel>
    </Dialog>
  );
}
