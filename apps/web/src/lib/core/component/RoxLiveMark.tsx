import { type RoxStage, roxOverview } from '@core/rox-activity';
import art from '@core/rox-activity/artwork.json';
import { roxStages } from '@core/rox-activity/overview';
import { markFinish, roxMarkPalette } from '@theme/signals/rox-mark';
import { createEffect, createMemo, on, onCleanup } from 'solid-js';
import { markPaint, markVars } from './mark-paint';
import { RoxMark } from './RoxMark';

function handoff(layer: SVGGElement, path: number[][], remove: boolean) {
  const frames = path.map(([percent, x, y, angle, sx, sy, opacity]) => ({
    offset: percent / 100,
    transform: `translate(${x}px,${y}px) rotate(${angle}deg) scale(${sx},${sy})`,
    opacity,
    easing: 'cubic-bezier(.42,0,.3,1)',
  }));
  // Keep a disappearing symbol hidden until its replacement has settled.
  if (frames[0].offset > 0) frames.unshift({ ...frames[0], offset: 0 });
  if (frames[frames.length - 1].offset < 1)
    frames.push({ ...frames[frames.length - 1], offset: 1 });
  layer.style.transformOrigin = '50px 50px';
  const animation = layer.animate(frames, { duration: 420, fill: 'both' });
  animation.onfinish = () => {
    if (remove) layer.remove();
    animation.cancel();
  };
  return () => {
    animation.cancel();
    if (remove) layer.remove();
  };
}

/** The Rox mark with what Rox is doing on its corner. Nothing shows there while
 * Rox is idle. Decorative: its owner provides the localized status description.
 * All SVG fragments are fixed local artwork. No event data is parsed as markup.
 */
export function RoxLiveMark(props: {
  size?: number;
  stage?: RoxStage;
  class?: string;
}) {
  const stage = createMemo(() => props.stage ?? roxOverview().stage);
  const signalColor = () => {
    const next = stage();
    const palette = roxMarkPalette();
    if (palette) return palette.colors[roxStages.indexOf(next)];
    if (next === 'error') return markPaint.error;
    if (next === 'approval') return markPaint.approval;
    return markPaint.ink;
  };
  let cell!: SVGGElement;
  createEffect(
    on(stage, (next, previous) => {
      // The last symbol stays in place while the signal shrinks away.
      if (next === 'idle') return;
      const outgoing = cell.firstElementChild;
      const incoming = document.createElementNS(
        'http://www.w3.org/2000/svg',
        'g'
      );
      incoming.innerHTML = art.signals[next];
      cell.append(incoming);
      if (
        !(outgoing instanceof SVGGElement) ||
        !previous ||
        previous === 'idle' ||
        !incoming.animate ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ) {
        outgoing?.remove();
        return;
      }
      const effect = outgoingEffect(previous, next);
      const leave = handoff(outgoing, effect[0], true);
      const enter = handoff(incoming, effect[1], false);
      onCleanup(() => {
        leave();
        enter();
      });
    })
  );
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      width={props.size ?? 32}
      height={props.size ?? 32}
      class={`rox-live-mark shrink-0 overflow-visible ${props.class ?? ''}`}
      style={markVars(markFinish())}
      data-rox-state={stage()}
    >
      <RoxMark size={100} />
      <g
        class="rox-live-signal"
        data-idle={stage() === 'idle' ? '' : undefined}
      >
        <circle
          cx="81"
          cy="81"
          r="23"
          fill={signalColor()}
          stroke={markPaint.sky}
          stroke-width="6"
        />
        <g
          ref={cell}
          transform="translate(66 66) scale(.3)"
          color={markPaint.sky}
        />
      </g>
    </svg>
  );
}

function outgoingEffect(from: RoxStage, to: RoxStage) {
  let index = art.targets[to];
  if (to !== 'cancelled') {
    if (from === 'approval') index = 4;
    if (from === 'paused') index = 7;
    if (from === 'error') index = 8;
  }
  return Object.values(art.bridges)[index - 1];
}
