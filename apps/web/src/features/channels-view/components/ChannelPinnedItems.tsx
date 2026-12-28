import { t } from '@app/lib/i18n';
import { toast } from '@core/component/Toast/Toast';
import { fireAndForget } from '@core/util/fireAndForget';
import ArrowDownIcon from '@icon/system/regular/arrow-down.svg';
import ArrowUpIcon from '@icon/system/regular/arrow-up.svg';
import DatabaseIcon from '@icon/system/regular/database.svg';
import DocumentIcon from '@icon/system/regular/file-text.svg';
import LinkIcon from '@icon/system/regular/link.svg';
import ManageIcon from '@icon/system/regular/pencil-simple.svg';
import PlusIcon from '@icon/system/regular/plus.svg';
import PinIcon from '@icon/system/regular/push-pin.svg';
import TrashIcon from '@icon/system/regular/trash.svg';
import { Button, Dropdown, TruncatedText } from '@ui';
import { createSignal, For, Show } from 'solid-js';
import type { ChannelPinKind, ChannelTabItem } from '../core/channel-tabs';
import type { ChannelTabs } from '../primitives/create-channel-tabs';
import { AddPinDialog, ManagePinsDialog } from './channel-pin-dialogs';

/** More would leave the conversation's name and actions no room. */
const PINS_IN_ROW = 3;

/**
 * What is pinned in a conversation, beside its sections in the top bar. Pins
 * that don't fit, or all of them when `collapsed`, are in the menu.
 */
export function ChannelPinnedItems(props: {
  pins: ChannelTabs;
  collapsed: boolean;
  onOpen: (tab: ChannelTabItem) => void;
}) {
  const [adding, setAdding] = createSignal<ChannelPinKind>('document');
  const [dialog, setDialog] = createSignal<'add' | 'manage'>();
  const inRow = () =>
    props.collapsed ? [] : props.pins.tabs().slice(0, PINS_IN_ROW);
  const inMenu = () => props.pins.tabs().slice(inRow().length);
  const menuLabel = () =>
    inMenu().length > 0
      ? t('channelPins.more', { count: inMenu().length })
      : t('channelPins.pin');

  const startAdding = (kind: ChannelPinKind) => {
    setAdding(kind);
    setDialog('add');
  };
  const reportRefusal = async (change: Promise<boolean>) => {
    if (!(await change)) toast.failure(t('channelPins.changeRefused'));
  };

  return (
    <div class="flex shrink-0 items-center gap-1">
      <For each={inRow()}>
        {(tab) => (
          <Button
            variant="ghost"
            size="sm"
            class="max-w-40"
            onClick={() => props.onOpen(tab)}
          >
            <PinIcon class="size-3.5 shrink-0" />
            <TruncatedText text={tab.title} class="min-w-0" />
          </Button>
        )}
      </For>
      <Dropdown placement="bottom-start">
        <Dropdown.Trigger
          variant="ghost"
          size={inMenu().length > 0 ? 'sm' : 'icon-sm'}
          aria-label={menuLabel()}
          tooltip={menuLabel()}
        >
          <Show
            when={inMenu().length > 0}
            fallback={<PlusIcon class="size-3.5" />}
          >
            <PinIcon class="size-3.5 shrink-0" />
            <span class="tabular-nums">
              {inRow().length > 0 ? `+${inMenu().length}` : inMenu().length}
            </span>
          </Show>
        </Dropdown.Trigger>
        <Dropdown.Content class="min-w-52 max-w-72">
          <Show when={inMenu().length > 0}>
            <Dropdown.Group>
              <For each={inMenu()}>
                {(tab) => (
                  <Dropdown.Item onSelect={() => props.onOpen(tab)}>
                    <PinIcon class="size-4 shrink-0" />
                    <span class="min-w-0 truncate">{tab.title}</span>
                  </Dropdown.Item>
                )}
              </For>
            </Dropdown.Group>
          </Show>
          <Dropdown.Group>
            <Dropdown.Item onSelect={() => startAdding('document')}>
              <DocumentIcon class="size-4 shrink-0" />
              {t('channelPins.document')}
            </Dropdown.Item>
            <Dropdown.Item onSelect={() => startAdding('database')}>
              <DatabaseIcon class="size-4 shrink-0" />
              {t('channelPins.database')}
            </Dropdown.Item>
            <Dropdown.Item onSelect={() => startAdding('external_link')}>
              <LinkIcon class="size-4 shrink-0" />
              {t('channelPins.external_link')}
            </Dropdown.Item>
          </Dropdown.Group>
          <Show when={props.pins.tabs().length > 0}>
            <Dropdown.Group>
              <Dropdown.Item onSelect={() => setDialog('manage')}>
                <ManageIcon class="size-4 shrink-0" />
                {t('channelPins.manage')}
              </Dropdown.Item>
            </Dropdown.Group>
          </Show>
        </Dropdown.Content>
      </Dropdown>
      <AddPinDialog
        kind={adding()}
        open={dialog() === 'add'}
        onOpenChange={(open) => setDialog(open ? 'add' : undefined)}
        onAdd={props.pins.add}
      />
      <ManagePinsDialog
        open={dialog() === 'manage'}
        onOpenChange={(open) => setDialog(open ? 'manage' : undefined)}
      >
        <For
          each={props.pins.tabs()}
          fallback={
            <p class="text-sm text-ink-muted">{t('channelPins.empty')}</p>
          }
        >
          {(tab, index) => (
            <li class="flex min-w-0 items-center gap-1">
              <TruncatedText
                text={tab.title}
                class="mr-auto min-w-0 text-sm text-ink"
              />
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('channelPins.moveUp', { name: tab.title })}
                disabled={index() === 0}
                onClick={() =>
                  fireAndForget(
                    reportRefusal(props.pins.move(tab.id, -1)),
                    'channels-view.pins'
                  )
                }
              >
                <ArrowUpIcon class="size-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('channelPins.moveDown', { name: tab.title })}
                disabled={index() === props.pins.tabs().length - 1}
                onClick={() =>
                  fireAndForget(
                    reportRefusal(props.pins.move(tab.id, 1)),
                    'channels-view.pins'
                  )
                }
              >
                <ArrowDownIcon class="size-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('channelPins.unpin', { name: tab.title })}
                tooltip={t('channelPins.unpinShort')}
                onClick={() =>
                  fireAndForget(
                    reportRefusal(props.pins.remove(tab.id)),
                    'channels-view.pins'
                  )
                }
              >
                <TrashIcon class="size-3.5" />
              </Button>
            </li>
          )}
        </For>
      </ManagePinsDialog>
    </div>
  );
}
