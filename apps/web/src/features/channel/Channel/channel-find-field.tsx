import { SearchbarInput } from '@app/features/next-soup/soup-view/filters-bar/soup-view-search-bar';
import { t } from '@app/lib/i18n';
import { useFindBarField } from '@core/component/FindBar';
import type { EditorControls } from '@core/component/LexicalMarkdown/builder/types';
import type { IUser } from '@core/user/types';
import { $selectAll } from 'lexical';
import { type Accessor, onCleanup } from 'solid-js';
import { CHANNEL_FIND_SCOPE, channelMembersTyped } from './channel-find-query';

/** The find field's editor, for focusing it as it mounts. */
export const CHANNEL_FIND_FIELD_SELECTOR = `[data-channel-message-list] [data-channel-find-field] [contenteditable="true"]`;

/**
 * The channel find bar's field: the Search field's editor, drawing `from:`
 * as the Search view does and offering the channel's members after it, with
 * the find bar's keys.
 */
export function ChannelFindField(props: {
  members: Accessor<IUser[]>;
  viewerId: Accessor<string | undefined>;
}) {
  const { controller, keys } = useFindBarField();
  onCleanup(() => controller.setInputEl(undefined));
  const connect = (controls: EditorControls) => {
    const lexical = controls.getLexical();
    controller.setInputEl({
      focus: () => controls.focus(),
      select: () => lexical.update(() => $selectAll()),
      contains: (node) => !!node && !!lexical.getRootElement()?.contains(node),
    });
  };
  return (
    <div class="contents" data-channel-find-field>
      <SearchbarInput
        variant="inline"
        operators
        scope={CHANNEL_FIND_SCOPE}
        people={(typed) =>
          channelMembersTyped(props.members(), typed, props.viewerId())
        }
        keys={keys}
        autoFocus
        placeholder={t('officeTools.find')}
        label={t('officeTools.find')}
        value={controller.query()}
        initialValue={controller.query()}
        onChange={controller.setQuery}
        onConnect={connect}
      />
    </div>
  );
}
