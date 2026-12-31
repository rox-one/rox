import { t } from '@app/lib/i18n';
import { useHandleFileUpload } from '@app/util/handleFileUpload';
import { useMaybeBlockId, useMaybeBlockName } from '@core/block';
import { fileSelector } from '@core/directive/fileSelector';
import { folderSelector } from '@core/directive/folderSelector';
import { isMobile } from '@core/mobile/isMobile';
import { handleFolderSelect } from '@core/util/upload';
import { Telemetry } from '@rox-one/observability';
import { createMemo, Show } from 'solid-js';

false && fileSelector;
false && folderSelector;

export function FolderDropZone() {
  const blockName = useMaybeBlockName();
  const blockId = useMaybeBlockId();
  const projectId = createMemo(() => {
    if (blockName === 'project' && blockId) {
      return blockId;
    }
    return undefined;
  });

  const handleFileUpload = useHandleFileUpload({ projectId: projectId() });

  return (
    <Show when={!isMobile()}>
      <div class="drop-zone flex w-full flex-col items-center justify-center rounded-md border border-dashed border-edge-muted bg-hover py-8">
        <p class="text-ink-muted">{t('emptyLists.dropHere')}</p>
        <p class="text-ink-muted">
          {t('emptyLists.or')}{' '}
          <button
            type="button"
            use:fileSelector={{
              multiple: true,
              nativeUpload: true,
              onSelect: (files) => {
                handleFileUpload(files).catch((error) =>
                  Telemetry.error(error, { surface: 'file-upload' })
                );
              },
            }}
            class="border-0 bg-transparent p-0 font-[inherit] text-inherit underline"
          >
            {t('emptyLists.uploadFiles')}
          </button>{' '}
          /{' '}
          <button
            type="button"
            use:folderSelector={{
              onSelect: async (files) => {
                await handleFolderSelect(files, handleFileUpload);
              },
            }}
            class="border-0 bg-transparent p-0 font-[inherit] text-inherit underline"
          >
            {t('emptyLists.uploadFolders')}
          </button>
        </p>
      </div>
    </Show>
  );
}
