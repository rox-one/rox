/**
 * The presentation editor's keyboard shortcuts: PowerPoint's documented
 * ones ("Keyboard shortcuts in PowerPoint"), with Cmd for Ctrl on macOS.
 * One table: the app's hotkey system registers it, and the editor's own
 * listener runs it where that system is off (touch devices with a keyboard).
 */

import { t } from '@app/lib/i18n';
import type { ValidHotkey } from '@core/hotkey/types';

export type PptxShortcutId =
  | 'newSlide'
  | 'duplicateSlide'
  | 'nextSlide'
  | 'previousSlide'
  | 'moveSlideUp'
  | 'moveSlideDown'
  | 'moveSlideToStart'
  | 'moveSlideToEnd'
  | 'save'
  | 'saveAs'
  | 'print'
  | 'undo'
  | 'redo'
  | 'find'
  | 'replace'
  | 'link'
  | 'comment'
  | 'equation'
  | 'spelling'
  | 'present'
  | 'presentFromCurrent'
  | 'presenterView'
  | 'presenterViewFromCurrent'
  | 'zoomIn'
  | 'zoomOut'
  | 'zoomFit'
  | 'guides'
  | 'gridlines'
  | 'selectionPane'
  | 'formatPane'
  | 'formatBackground'
  | 'selectAll'
  | 'duplicate'
  | 'group'
  | 'ungroup'
  | 'bringForward'
  | 'sendBackward'
  | 'rotateRight'
  | 'rotateLeft'
  | 'nudgeLeft'
  | 'nudgeRight'
  | 'nudgeUp'
  | 'nudgeDown'
  | 'nudgeFarLeft'
  | 'nudgeFarRight'
  | 'nudgeFarUp'
  | 'nudgeFarDown'
  | 'growWidth'
  | 'shrinkWidth'
  | 'growHeight'
  | 'shrinkHeight'
  | 'nextPlaceholder'
  | 'copyFormat'
  | 'pasteFormat'
  | 'bold'
  | 'italic'
  | 'underline'
  | 'subscript'
  | 'superscript'
  | 'clearFormatting'
  | 'changeCase'
  | 'fontBox'
  | 'growFont'
  | 'shrinkFont'
  | 'growFontOnePoint'
  | 'shrinkFontOnePoint'
  | 'alignLeft'
  | 'alignCenter'
  | 'alignRight'
  | 'justify'
  | 'promoteParagraph'
  | 'demoteParagraph';

export interface PptxShortcut {
  id: PptxShortcutId;
  keys: ValidHotkey[];
  section: string;
  /** What it does, for the app's shortcut sheet and the docs table. */
  description: string;
}

/**
 * Combinations the browser keeps for itself (new window or tab, close,
 * quit, switching tabs): a page never sees them, so none is bound.
 */
export const BROWSER_RESERVED: readonly ValidHotkey[] = [
  'cmd+n',
  'shift+cmd+n',
  'cmd+t',
  'shift+cmd+t',
  'cmd+w',
  'shift+cmd+w',
  'cmd+q',
  'ctrl+tab',
  'ctrl+shift+tab',
  'cmd+1',
  'cmd+2',
  'cmd+3',
  'cmd+4',
  'cmd+5',
  'cmd+6',
  'cmd+7',
  'cmd+8',
  'cmd+9',
];

/**
 * The table. `mac` picks keys that differ: Control+Space clears character
 * formatting on a Mac, where Cmd+Space is Spotlight.
 */
export function pptxShortcuts(mac: boolean): PptxShortcut[] {
  const slides = t('presentationEditor.slidesAndFiles');
  const objects = t('presentationEditor.objects');
  const text = t('presentationEditor.text');
  const view = t('presentationEditor.viewAndReview');
  return [
    {
      id: 'newSlide',
      keys: ['cmd+m'],
      section: slides,
      description: t('presentationEditor.newSlide'),
    },
    {
      id: 'duplicateSlide',
      keys: ['shift+cmd+d'],
      section: slides,
      description: t('presentationEditor.duplicateSlide'),
    },
    {
      id: 'nextSlide',
      keys: ['pagedown'],
      section: slides,
      description: t('presentationEditor.nextSlide'),
    },
    {
      id: 'previousSlide',
      keys: ['pageup'],
      section: slides,
      description: t('presentationEditor.previousSlide'),
    },
    {
      id: 'moveSlideUp',
      keys: ['cmd+arrowup'],
      section: slides,
      description: t('presentationEditor.moveSlideUpNothingSelected'),
    },
    {
      id: 'moveSlideDown',
      keys: ['cmd+arrowdown'],
      section: slides,
      description: t('presentationEditor.moveSlideDownNothingSelected'),
    },
    {
      id: 'moveSlideToStart',
      keys: ['shift+cmd+arrowup'],
      section: slides,
      description: t(
        'presentationEditor.moveSlideToTheBeginningNothingSelected'
      ),
    },
    {
      id: 'moveSlideToEnd',
      keys: ['shift+cmd+arrowdown'],
      section: slides,
      description: t('presentationEditor.moveSlideToTheEndNothingSelected'),
    },
    {
      id: 'save',
      keys: ['cmd+s'],
      section: slides,
      description: t('presentationEditor.save'),
    },
    {
      id: 'saveAs',
      keys: ['shift+cmd+s'],
      section: slides,
      description: t('presentationEditor.saveACopyDownload'),
    },
    {
      id: 'print',
      keys: ['cmd+p'],
      section: slides,
      description: t('presentationEditor.print'),
    },
    {
      id: 'undo',
      keys: ['cmd+z'],
      section: slides,
      description: t('presentationEditor.undo'),
    },
    {
      id: 'redo',
      keys: ['cmd+y', 'shift+cmd+z'],
      section: slides,
      description: t('presentationEditor.redo'),
    },
    {
      id: 'find',
      keys: ['cmd+f'],
      section: slides,
      description: t('presentationEditor.find'),
    },
    {
      id: 'replace',
      keys: ['cmd+h', 'shift+cmd+h'],
      section: slides,
      description: t('presentationEditor.replace'),
    },
    {
      id: 'present',
      keys: ['f5'],
      section: view,
      description: t('presentationEditor.slideShowFromTheBeginning'),
    },
    {
      id: 'presentFromCurrent',
      keys: ['shift+f5'],
      section: view,
      description: t('presentationEditor.slideShowFromTheCurrentSlide'),
    },
    {
      id: 'presenterView',
      keys: ['opt+f5'],
      section: view,
      description: t('presentationEditor.presenterViewTitle'),
    },
    {
      id: 'presenterViewFromCurrent',
      keys: ['opt+shift+f5'],
      section: view,
      description: t('presentationEditor.presenterViewFromTheCurrentSlide'),
    },
    {
      id: 'zoomIn',
      // `cmd++`: a keypad plus, or a layout (German) where + needs no Shift.
      keys: ['cmd+=', 'shift+cmd+=', 'cmd++'],
      section: view,
      description: t('presentationEditor.zoomInNothingSelected'),
    },
    {
      id: 'zoomOut',
      keys: ['cmd+-'],
      section: view,
      description: t('presentationEditor.zoomOut'),
    },
    {
      id: 'zoomFit',
      keys: ['opt+cmd+o', 'cmd+0'],
      section: view,
      description: t('presentationEditor.fitSlideToWindow'),
    },
    {
      id: 'guides',
      keys: ['opt+f9'],
      section: view,
      description: t('presentationEditor.showGuides'),
    },
    {
      id: 'gridlines',
      keys: ['shift+f9'],
      section: view,
      description: t('presentationEditor.showGridlines'),
    },
    {
      id: 'selectionPane',
      keys: ['opt+f10'],
      section: view,
      description: t('presentationEditor.selectionPaneTitle'),
    },
    {
      id: 'spelling',
      keys: ['f7'],
      section: view,
      description: t('presentationEditor.spelling'),
    },
    {
      id: 'comment',
      keys: ['opt+cmd+m'],
      section: view,
      description: t('presentationEditor.newCommentTitle'),
    },
    {
      id: 'link',
      keys: ['cmd+k'],
      section: objects,
      description: t('presentationEditor.insertLinkTitle'),
    },
    {
      id: 'equation',
      keys: ['opt+='],
      section: objects,
      description: t('presentationEditor.insertEquation'),
    },
    {
      id: 'formatPane',
      keys: ['shift+cmd+1'],
      section: objects,
      description: t('presentationEditor.formatTheSelectedObject'),
    },
    {
      id: 'formatBackground',
      keys: ['shift+cmd+2'],
      section: objects,
      description: t('presentationEditor.formatTheSlideBackground'),
    },
    {
      id: 'selectAll',
      keys: ['cmd+a'],
      section: objects,
      description: t('presentationEditor.selectAllObjectsOrAllTextWhile'),
    },
    {
      id: 'duplicate',
      keys: ['cmd+d'],
      section: objects,
      description: t('presentationEditor.duplicate'),
    },
    {
      id: 'group',
      keys: ['cmd+g'],
      section: objects,
      description: t('presentationEditor.group'),
    },
    {
      id: 'ungroup',
      keys: ['shift+cmd+g'],
      section: objects,
      description: t('presentationEditor.ungroup'),
    },
    {
      id: 'bringForward',
      keys: ['shift+cmd+]'],
      section: objects,
      description: t('presentationEditor.bringForward'),
    },
    {
      id: 'sendBackward',
      keys: ['shift+cmd+['],
      section: objects,
      description: t('presentationEditor.sendBackward'),
    },
    {
      id: 'rotateRight',
      keys: ['opt+arrowright'],
      section: objects,
      description: t('presentationEditor.rotate15DegreesClockwise'),
    },
    {
      id: 'rotateLeft',
      keys: ['opt+arrowleft'],
      section: objects,
      description: t('presentationEditor.rotate15DegreesCounterclockwise'),
    },
    {
      id: 'nudgeLeft',
      keys: ['cmd+arrowleft'],
      section: objects,
      description: t('presentationEditor.nudgeLeftHalfAPoint'),
    },
    {
      id: 'nudgeRight',
      keys: ['cmd+arrowright'],
      section: objects,
      description: t('presentationEditor.nudgeRightHalfAPoint'),
    },
    {
      id: 'nudgeUp',
      keys: ['cmd+arrowup'],
      section: objects,
      description: t('presentationEditor.nudgeUpHalfAPoint'),
    },
    {
      id: 'nudgeDown',
      keys: ['cmd+arrowdown'],
      section: objects,
      description: t('presentationEditor.nudgeDownHalfAPoint'),
    },
    {
      id: 'nudgeFarLeft',
      keys: ['shift+cmd+arrowleft'],
      section: objects,
      description: t('presentationEditor.nudgeLeft10Points'),
    },
    {
      id: 'nudgeFarRight',
      keys: ['shift+cmd+arrowright'],
      section: objects,
      description: t('presentationEditor.nudgeRight10Points'),
    },
    {
      id: 'nudgeFarUp',
      keys: ['shift+cmd+arrowup'],
      section: objects,
      description: t('presentationEditor.nudgeUp10Points'),
    },
    {
      id: 'nudgeFarDown',
      keys: ['shift+cmd+arrowdown'],
      section: objects,
      description: t('presentationEditor.nudgeDown10Points'),
    },
    {
      id: 'growWidth',
      keys: ['shift+arrowright'],
      section: objects,
      description: t('presentationEditor.make1PointWider'),
    },
    {
      id: 'shrinkWidth',
      keys: ['shift+arrowleft'],
      section: objects,
      description: t('presentationEditor.make1PointNarrower'),
    },
    {
      id: 'growHeight',
      keys: ['shift+arrowup'],
      section: objects,
      description: t('presentationEditor.make1PointTaller'),
    },
    {
      id: 'shrinkHeight',
      keys: ['shift+arrowdown'],
      section: objects,
      description: t('presentationEditor.make1PointShorter'),
    },
    {
      id: 'nextPlaceholder',
      keys: ['cmd+enter'],
      section: objects,
      description: t('presentationEditor.nextTitleOrBodyPlaceholder'),
    },
    {
      id: 'copyFormat',
      keys: ['shift+cmd+c'],
      section: objects,
      description: t('presentationEditor.copyFormatting'),
    },
    {
      id: 'pasteFormat',
      keys: ['shift+cmd+v'],
      section: objects,
      description: t('presentationEditor.pasteFormatting'),
    },
    {
      id: 'bold',
      keys: ['cmd+b'],
      section: text,
      description: t('presentationEditor.bold'),
    },
    {
      id: 'italic',
      keys: ['cmd+i'],
      section: text,
      description: t('presentationEditor.italic'),
    },
    {
      id: 'underline',
      keys: ['cmd+u'],
      section: text,
      description: t('presentationEditor.underline'),
    },
    {
      id: 'subscript',
      keys: ['cmd+='],
      section: text,
      description: t('presentationEditor.subscript'),
    },
    {
      id: 'superscript',
      keys: ['shift+cmd+='],
      section: text,
      description: t('presentationEditor.superscript'),
    },
    {
      id: 'clearFormatting',
      keys: [mac ? 'ctrl+space' : 'cmd+space'],
      section: text,
      description: t('presentationEditor.clearCharacterFormatting'),
    },
    {
      id: 'changeCase',
      keys: ['shift+f3'],
      section: text,
      description: t('presentationEditor.changeCase'),
    },
    {
      id: 'fontBox',
      keys: ['shift+cmd+f'],
      section: text,
      description: t('presentationEditor.chooseAFont'),
    },
    {
      id: 'growFont',
      keys: ['shift+cmd+.'],
      section: text,
      description: t('presentationEditor.increaseFontSize'),
    },
    {
      id: 'shrinkFont',
      keys: ['shift+cmd+,'],
      section: text,
      description: t('presentationEditor.decreaseFontSize'),
    },
    {
      id: 'growFontOnePoint',
      keys: ['cmd+]'],
      section: text,
      description: t('presentationEditor.increaseFontSizeBy1Point'),
    },
    {
      id: 'shrinkFontOnePoint',
      keys: ['cmd+['],
      section: text,
      description: t('presentationEditor.decreaseFontSizeBy1Point'),
    },
    {
      id: 'alignLeft',
      keys: ['cmd+l'],
      section: text,
      description: t('presentationEditor.alignLeft'),
    },
    {
      id: 'alignCenter',
      keys: ['cmd+e'],
      section: text,
      description: t('presentationEditor.center'),
    },
    {
      id: 'alignRight',
      keys: ['cmd+r'],
      section: text,
      description: t('presentationEditor.alignRight'),
    },
    {
      id: 'justify',
      keys: ['cmd+j'],
      section: text,
      description: t('presentationEditor.justify'),
    },
    {
      id: 'promoteParagraph',
      // A Mac's Option+Shift+arrow extends the selection by a word.
      keys: [mac ? 'cmd+[' : 'opt+shift+arrowleft'],
      section: text,
      description: t('presentationEditor.promoteParagraphWhileTyping'),
    },
    {
      id: 'demoteParagraph',
      keys: [mac ? 'cmd+]' : 'opt+shift+arrowright'],
      section: text,
      description: t('presentationEditor.demoteParagraphWhileTyping'),
    },
  ];
}
