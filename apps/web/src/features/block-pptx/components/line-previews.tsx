/**
 * Small drawings of outline dash patterns and arrowheads, shown in the
 * Format pane's Dash type and arrow pickers in place of their names alone.
 */

import { t } from '@app/lib/i18n';
import { match } from 'ts-pattern';

/** Dash and gap lengths, in multiples of the line width (as the engine's presets). */
const DASH_PATTERNS: Record<string, number[]> = {
  solid: [],
  dot: [1, 3],
  dash: [4, 3],
  lgDash: [8, 3],
  dashDot: [4, 3, 1, 3],
  lgDashDot: [8, 3, 1, 3],
  lgDashDotDot: [8, 3, 1, 3, 1, 3],
  sysDash: [3, 1],
  sysDot: [1, 1],
  sysDashDot: [3, 1, 1, 1],
  sysDashDotDot: [3, 1, 1, 1, 1, 1],
};

/** The outline dash presets, in PowerPoint's order. */
export const DASH_OPTIONS = [
  {
    value: 'solid',
    get label() {
      return t('presentationEditor.solid');
    },
  },
  {
    value: 'sysDot',
    get label() {
      return t('presentationEditor.roundDot');
    },
  },
  {
    value: 'sysDash',
    get label() {
      return t('presentationEditor.squareDot');
    },
  },
  {
    value: 'dash',
    get label() {
      return t('presentationEditor.dash');
    },
  },
  {
    value: 'dashDot',
    get label() {
      return t('presentationEditor.dashDot');
    },
  },
  {
    value: 'lgDash',
    get label() {
      return t('presentationEditor.longDash');
    },
  },
  {
    value: 'lgDashDot',
    get label() {
      return t('presentationEditor.longDashDot');
    },
  },
  {
    value: 'lgDashDotDot',
    get label() {
      return t('presentationEditor.longDashDotDot');
    },
  },
  // Presets PowerPoint reads but no longer offers.
  {
    value: 'dot',
    get label() {
      return t('presentationEditor.dot');
    },
  },
  {
    value: 'sysDashDot',
    get label() {
      return t('presentationEditor.squareDashDot');
    },
  },
  {
    value: 'sysDashDotDot',
    get label() {
      return t('presentationEditor.squareDashDotDot');
    },
  },
];

/** Arrowheads `setLine` takes. */
export const ARROW_OPTIONS = [
  {
    value: 'none',
    get label() {
      return t('presentationEditor.none');
    },
  },
  {
    value: 'triangle',
    get label() {
      return t('presentationEditor.arrow');
    },
  },
  {
    value: 'arrow',
    get label() {
      return t('presentationEditor.openArrow');
    },
  },
  {
    value: 'stealth',
    get label() {
      return t('presentationEditor.stealthArrow');
    },
  },
  {
    value: 'diamond',
    get label() {
      return t('presentationEditor.diamond');
    },
  },
  {
    value: 'oval',
    get label() {
      return t('presentationEditor.oval');
    },
  },
];

const STROKE = 2;

/** A horizontal line drawn with a dash preset. */
export function DashPreview(props: { dash: string }) {
  // Round dots are zero-length dashes with round caps, as PowerPoint draws them.
  const pattern = () =>
    props.dash === 'sysDot'
      ? `0.01 ${2 * STROKE}`
      : (DASH_PATTERNS[props.dash] ?? []).map((n) => n * STROKE).join(' ');
  return (
    <svg viewBox="0 0 40 8" class="h-2 w-10" aria-hidden="true">
      <line
        x1="0"
        y1="4"
        x2="40"
        y2="4"
        stroke="currentColor"
        stroke-width={STROKE}
        stroke-dasharray={pattern() || undefined}
        stroke-linecap={props.dash === 'sysDot' ? 'round' : 'butt'}
      />
    </svg>
  );
}

/** A line ending in an arrowhead, at its start or its end. */
export function ArrowPreview(props: { head: string; at: 'start' | 'end' }) {
  const head = () =>
    match(props.head)
      .with('triangle', () => (
        <path d="M40 4 L32 0 L32 8 Z" fill="currentColor" />
      ))
      .with('stealth', () => (
        <path d="M40 4 L31 0 L34 4 L31 8 Z" fill="currentColor" />
      ))
      .with('arrow', () => (
        <path
          d="M32 0 L40 4 L32 8"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
        />
      ))
      .with('diamond', () => (
        <path d="M40 4 L36 0 L32 4 L36 8 Z" fill="currentColor" />
      ))
      .with('oval', () => <circle cx="36" cy="4" r="3.5" fill="currentColor" />)
      .otherwise(() => null);
  return (
    <svg
      viewBox="0 0 40 8"
      class="h-2 w-10"
      aria-hidden="true"
      style={{ transform: props.at === 'start' ? 'scaleX(-1)' : undefined }}
    >
      <line
        x1="0"
        y1="4"
        x2={props.head === 'none' ? 40 : 34}
        y2="4"
        stroke="currentColor"
        stroke-width="1.5"
      />
      {head()}
    </svg>
  );
}
