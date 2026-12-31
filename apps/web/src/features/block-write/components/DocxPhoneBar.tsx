/**
 * The Word editor's commands on a phone: Undo and Redo, and buttons that open
 * the ribbon's tabs as a sheet of tiles (`OfficeCommandSheet`), shown under
 * the pages in place of the desktop ribbon.
 */

import { t } from '@app/lib/i18n';
import {
  OfficeCommandSheet,
  OfficePhoneBar,
  OfficePhoneButton,
} from '@core/component/OfficeRibbon/phone';
import ArrowClockwise from '@icon/system/regular/arrow-clockwise.svg';
import ArrowCounterClockwise from '@icon/system/regular/arrow-counter-clockwise.svg';
import ChatCircleText from '@icon/system/regular/chat-circle-text.svg';
import DotsThree from '@icon/system/regular/dots-three.svg';
import MagnifyingGlass from '@icon/system/regular/magnifying-glass.svg';
import Plus from '@icon/system/regular/plus.svg';
import TextAa from '@icon/system/regular/text-aa.svg';
import { createSignal, mergeProps, Show } from 'solid-js';
import {
  type DocxRibbonProps,
  type DocxTableOp,
  docxRibbonTabs,
} from './DocxRibbon';

export function DocxPhoneBar(props: DocxRibbonProps) {
  const [tab, setTab] = createSignal('home');
  const [open, setOpen] = createSignal(false);
  const show = (id: string) => {
    setTab(id);
    setOpen(true);
  };
  // Close the sheet before actions that open UI on the page, insert blocks or
  // notes behind the sheet, or remove the active Table tab.
  const sheetProps = mergeProps(props, {
    onFind: () => {
      setOpen(false);
      props.onFind();
    },
    onComment: () => {
      setOpen(false);
      props.onComment();
    },
    onInsertTable: () => {
      setOpen(false);
      props.onInsertTable();
    },
    onInsertNote: (endnote: boolean) => {
      setOpen(false);
      props.onInsertNote(endnote);
    },
    onTable: (op: DocxTableOp) => {
      if (op === 'deleteTable') setOpen(false);
      props.onTable(op);
    },
  });
  return (
    <>
      <OfficePhoneBar keepFocus testId="docx-phone-toolbar">
        <Show when={props.canEdit}>
          <OfficePhoneButton
            label={t('documentEditor.undo')}
            icon={<ArrowCounterClockwise class="size-6 shrink-0" />}
            onClick={() => props.onUndo()}
          />
          <OfficePhoneButton
            label={t('documentEditor.redo')}
            icon={<ArrowClockwise class="size-6 shrink-0" />}
            onClick={() => props.onRedo()}
          />
          <OfficePhoneButton
            label={t('documentEditor.format')}
            icon={<TextAa class="size-6 shrink-0" />}
            data-testid="docx-phone-format"
            aria-haspopup="dialog"
            onClick={() => show('home')}
          />
          <OfficePhoneButton
            label={t('documentEditor.insert')}
            icon={<Plus class="size-6 shrink-0" />}
            data-testid="docx-phone-insert"
            aria-haspopup="dialog"
            onClick={() => show('insert')}
          />
        </Show>
        <OfficePhoneButton
          label={t('documentEditor.commentOnSelection')}
          icon={<ChatCircleText class="size-6 shrink-0" />}
          disabled={!props.canComment}
          onClick={() => props.onComment()}
        />
        <OfficePhoneButton
          label={t('officeTools.findAndReplace')}
          icon={<MagnifyingGlass class="size-6 shrink-0" />}
          onClick={() => props.onFind()}
        />
        <OfficePhoneButton
          label={t('documentEditor.moreCommands')}
          icon={<DotsThree class="size-6 shrink-0" />}
          data-testid="docx-phone-more"
          aria-haspopup="dialog"
          onClick={() => show(tab())}
        />
      </OfficePhoneBar>
      <Show when={open()}>
        <OfficeCommandSheet
          tabs={docxRibbonTabs(sheetProps)}
          activeTab={tab()}
          onTabChange={setTab}
          keepFocus
          testId="docx-phone-ribbon"
          onClose={() => setOpen(false)}
        />
      </Show>
    </>
  );
}
