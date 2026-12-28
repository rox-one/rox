import { t } from '@app/lib/i18n';
import { useSplitLayout } from '@components/app/split-layout/layout';
import { toast } from '@core/component/Toast/Toast';
import { itemToBlockName } from '@core/constant/allBlocks';
import { catchToResult } from '@core/util/result';
import { openExternalUrl } from '@core/util/url';
import { fetchDocumentMetadata } from '@queries/storage/document-metadata';
import type { ChannelTabItem } from '../core/channel-tabs';

/** Opens what a conversation's pin leads to. */
export function useOpenChannelTab() {
  const { openWithSplit } = useSplitLayout();
  return async (tab: ChannelTabItem) => {
    if (tab.kind === 'external_link') {
      if (tab.targetUrl) openExternalUrl(tab.targetUrl);
      return;
    }
    const id = tab.targetEntityId;
    if (!id) return;
    if (tab.kind === 'database') {
      openWithSplit({ type: 'database', id }, { activate: true });
      return;
    }
    // A document's editor depends on its file type, which a pin doesn't store.
    const metadata = await catchToResult(() => fetchDocumentMetadata(id));
    if (metadata.isErr()) {
      toast.failure(t('channelPins.openFailed', { name: tab.title }));
      return;
    }
    const { fileType, subType } = metadata.value;
    openWithSplit(
      {
        type: itemToBlockName({
          type: 'document',
          fileType: fileType ?? undefined,
          subType:
            subType && subType !== 'initiative_description'
              ? { type: subType }
              : undefined,
        }),
        id,
      },
      { activate: true }
    );
  };
}
