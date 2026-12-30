import { type TranslationKey, t } from '@app/lib/i18n';
import ArrowUpRight from '@icon/system/regular/arrow-up-right.svg';
import Circle from '@icon/system/regular/circle.svg';
import Cursor from '@icon/system/regular/cursor.svg';
import Eraser from '@icon/system/regular/eraser.svg';
import Hand from '@icon/system/regular/hand.svg';
import LineSegment from '@icon/system/regular/line-segment.svg';
import Pencil from '@icon/system/regular/pencil-simple.svg';
import Rectangle from '@icon/system/regular/rectangle.svg';
import Text from '@icon/system/regular/text-t.svg';
import type { Component } from 'solid-js';
import { ElbowConnectorIcon } from '../../components/connector-style-icon';
import type { CanvasTool } from '../../primitives/create-canvas-state';

type CanvasToolDescription = {
  label: TranslationKey;
  icon: Component<{ class?: string }>;
  /** The key that picks the tool, for the tools that have one. */
  key?: string;
};

/**
 * How each tool is named and drawn. A view lists the tools it offers, in its
 * own order; this only describes them.
 */
export const CANVAS_TOOLS = {
  select: { label: 'canvasEditor.toolSelect', icon: Cursor, key: 'v' },
  pan: { label: 'canvasEditor.toolHand', icon: Hand, key: 'h' },
  rectangle: { label: 'canvasEditor.rectangle', icon: Rectangle, key: 'r' },
  ellipse: { label: 'canvasEditor.ellipse', icon: Circle, key: 'o' },
  arrow: { label: 'canvasEditor.arrow', icon: ArrowUpRight, key: 'a' },
  line: { label: 'canvasEditor.line', icon: LineSegment, key: 'l' },
  connector: { label: 'canvasEditor.connector', icon: ElbowConnectorIcon },
  pencil: { label: 'canvasEditor.pencil', icon: Pencil, key: 'p' },
  eraser: { label: 'canvasEditor.eraser', icon: Eraser, key: 'e' },
  text: { label: 'canvasEditor.text', icon: Text, key: 't' },
} satisfies Record<CanvasTool, CanvasToolDescription>;

/** The tool as a button names it, such as “Rectangle tool”. */
export const canvasToolName = (tool: CanvasTool) =>
  t('canvasEditor.toolNamed', { name: t(CANVAS_TOOLS[tool].label) });
