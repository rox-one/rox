import { markFinish, themeMarkFinish } from '@theme/signals/rox-mark';
import {
  createEffect,
  createUniqueId,
  type JSX,
  onCleanup,
  Show,
} from 'solid-js';
import { finishes } from '../identity/finish';
import { transitionFrame } from '../identity/flow';
import { loadingFlow, type MarkChoice } from '../identity/material';
import { type MarkState, pen } from '../identity/motion';
import { animateMark, showLine } from '../identity/player';
import { MarkSurface } from './MarkSurface';
import { markPaint, markVars } from './mark-paint';

const assetBase = import.meta.env.BASE_URL.endsWith('/')
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`;
export const ROX_MARK_SRC = `${assetBase}rox-mark.svg`;

type MarkProps = {
  class?: string;
  style?: JSX.CSSProperties;
  size?: number;
  fetchpriority?: 'high' | 'low' | 'auto';
  cover?: boolean;
  fit?: 'contain' | 'cover';
  state?: MarkState;
  /** Fixes the colors. Omit to follow the person's icon setting. */
  material?: MarkChoice;
  monochrome?: boolean;
  /** Actual fraction transferred. Omit when the total is unknown. */
  progress?: number;
  /** Optional manual pose for the loading sequence editor. */
  scrub?: { index: number; phase: number };
  label?: string;
};

/** Decorative unless labelled. The artwork has no baked-in transparent margin. */
export function RoxMark(props: MarkProps) {
  const id = createUniqueId();
  const finish = () => {
    if (!props.material) return markFinish();
    return props.material === 'theme'
      ? themeMarkFinish()
      : finishes[props.material];
  };
  const detailed = () => !props.monochrome && (props.size ?? 48) >= 32;
  const classes = () =>
    [
      !props.monochrome && 'rox-mark',
      (props.cover || props.fit === 'cover') && 'rox-mark-cover',
      props.class,
    ]
      .filter(Boolean)
      .join(' ') || undefined;
  const fraction = () =>
    Number.isFinite(props.progress)
      ? Math.min(1, Math.max(0, props.progress ?? 0))
      : undefined;
  const state = () => props.state ?? 'idle';
  let stem!: SVGPathElement;
  let bowl!: SVGPathElement;
  let leg!: SVGPathElement;
  let line!: SVGPathElement;
  createEffect(() => {
    const parts = { stem, bowl, leg, line };
    const flow = state() === 'loading' ? loadingFlow() : undefined;
    const scrub = props.scrub;
    if (scrub && flow) {
      const index = Math.max(0, Math.min(flow.steps.length - 1, scrub.index));
      showLine(parts, transitionFrame(flow.steps, index, scrub.phase));
      return;
    }
    const stop = animateMark(parts, state(), flow);
    if (stop) onCleanup(stop);
  });
  const fill = (part: 0 | 1 | 2) =>
    props.monochrome ? 'currentColor' : markPaint.tones[part];
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      class={classes()}
      style={
        props.monochrome
          ? props.style
          : { ...markVars(finish()), ...props.style }
      }
      width={props.size}
      height={props.size}
      viewBox={
        props.monochrome && fraction() === undefined
          ? '12 12 76 76'
          : '0 0 100 100'
      }
      aria-hidden={props.label ? undefined : true}
      role={props.label ? 'img' : undefined}
      aria-label={props.label}
      data-rox-state={state()}
      fill="none"
      stroke={
        props.monochrome
          ? 'currentColor'
          : state() === 'error'
            ? markPaint.error
            : markPaint.ink
      }
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <Show when={!props.monochrome}>
        <MarkSurface id={id} small={!detailed()} />
      </Show>
      <path ref={stem} data-rox-part="stem" fill={fill(0)} stroke="none" />
      <path ref={bowl} data-rox-part="bowl" fill={fill(1)} stroke="none" />
      <path ref={leg} data-rox-part="leg" fill={fill(2)} stroke="none" />
      <path ref={line} data-rox-part="line" stroke-width={pen} />
      <Show when={fraction() !== undefined}>
        <circle cx="50" cy="50" r="42" opacity=".2" stroke-width="6" />
        <circle
          cx="50"
          cy="50"
          r="42"
          transform="rotate(-90 50 50)"
          stroke-width="6"
          pathLength="1"
          stroke-dasharray={`${fraction()} 1`}
          opacity={fraction() ? 1 : 0}
        />
      </Show>
    </svg>
  );
}
