import { t } from '@app/lib/i18n';
import { fireAndForget } from '@core/util/fireAndForget';
import { ActionDialogShell, Button, Dialog, TextField } from '@ui';
import { createSignal, type ParentProps, Show } from 'solid-js';
import {
  type ChannelPinKind,
  type CreateChannelTabPayload,
  MAX_CHANNEL_TAB_TITLE_LENGTH,
  readPinDraft,
} from '../core/channel-tabs';

type DialogState = { open: boolean; onOpenChange: (open: boolean) => void };

/** Pins an address in the conversation; stays open with the reason when it can't. */
export function AddPinDialog(
  props: DialogState & {
    kind: ChannelPinKind;
    /** `false` when the person may not pin here. */
    onAdd: (
      pin: Omit<CreateChannelTabPayload, 'channelId'>
    ) => Promise<boolean>;
  }
) {
  const [target, setTarget] = createSignal('');
  const [title, setTitle] = createSignal('');
  const [pending, setPending] = createSignal(false);
  const [failure, setFailure] = createSignal<'title' | 'target' | 'refused'>();

  const changeOpen = (open: boolean) => {
    if (pending()) return;
    if (!open) {
      setTarget('');
      setTitle('');
      setFailure(undefined);
    }
    props.onOpenChange(open);
  };
  const submit = async () => {
    if (pending()) return;
    const draft = readPinDraft(props.kind, {
      title: title(),
      target: target(),
    });
    if ('invalid' in draft) {
      setFailure(draft.invalid);
      return;
    }
    setFailure(undefined);
    setPending(true);
    const added = await props.onAdd(draft.pin);
    setPending(false);
    if (added) changeOpen(false);
    else setFailure('refused');
  };
  const isLink = () => props.kind === 'external_link';

  return (
    <Dialog
      open={props.open}
      onOpenChange={changeOpen}
      position="center"
      class="ph-no-capture w-110"
      visibleScrim
    >
      <ActionDialogShell>
        <form
          class="flex min-h-0 flex-col"
          aria-busy={pending()}
          novalidate
          onSubmit={(event) => {
            event.preventDefault();
            fireAndForget(submit(), 'channels-view.pins');
          }}
        >
          <ActionDialogShell.Body>
            <ActionDialogShell.Header>
              <ActionDialogShell.Title>
                {t(`channelPins.${props.kind}`)}
              </ActionDialogShell.Title>
              <ActionDialogShell.Description>
                {t('channelPins.hint')}
              </ActionDialogShell.Description>
            </ActionDialogShell.Header>
            <TextField
              value={target()}
              onChange={(value) => {
                setTarget(value);
                setFailure(undefined);
              }}
              validationState={failure() === 'target' ? 'invalid' : 'valid'}
            >
              <TextField.Label>
                {isLink() ? t('channelPins.url') : t('channelPins.target')}
              </TextField.Label>
              <TextField.Input
                autocomplete="off"
                inputMode="url"
                placeholder={isLink() ? 'https://example.com' : undefined}
                readOnly={pending()}
                autofocus
              />
              <TextField.ErrorMessage>
                {isLink()
                  ? t('channelPins.invalidUrl')
                  : t('channelPins.invalidTarget')}
              </TextField.ErrorMessage>
            </TextField>
            <TextField
              value={title()}
              onChange={(value) => {
                setTitle(value);
                setFailure(undefined);
              }}
              validationState={failure() === 'title' ? 'invalid' : 'valid'}
            >
              <TextField.Label>{t('channelPins.title')}</TextField.Label>
              <TextField.Input
                autocomplete="off"
                maxLength={MAX_CHANNEL_TAB_TITLE_LENGTH}
                readOnly={pending()}
              />
              <TextField.ErrorMessage>
                {t('channelPins.invalidTitle')}
              </TextField.ErrorMessage>
            </TextField>
            <Show when={failure() === 'refused'}>
              <p role="alert" class="text-xs text-failure">
                {t('channelPins.addRefused')}
              </p>
            </Show>
          </ActionDialogShell.Body>
          <ActionDialogShell.Footer>
            <Button
              type="button"
              variant="ghost"
              disabled={pending()}
              onClick={() => changeOpen(false)}
            >
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" disabled={pending()}>
              {t('channelPins.pin')}
            </Button>
          </ActionDialogShell.Footer>
        </form>
      </ActionDialogShell>
    </Dialog>
  );
}

/** The conversation's pins as a list to reorder and unpin. */
export function ManagePinsDialog(props: ParentProps<DialogState>) {
  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      position="center"
      class="ph-no-capture w-110"
      visibleScrim
    >
      <ActionDialogShell>
        <ActionDialogShell.Body>
          <ActionDialogShell.Title>
            {t('channelPins.manage')}
          </ActionDialogShell.Title>
          <ul class="flex flex-col gap-1">{props.children}</ul>
        </ActionDialogShell.Body>
        <ActionDialogShell.Footer>
          <Button
            type="button"
            variant="primary"
            onClick={() => props.onOpenChange(false)}
          >
            {t('common.close')}
          </Button>
        </ActionDialogShell.Footer>
      </ActionDialogShell>
    </Dialog>
  );
}
