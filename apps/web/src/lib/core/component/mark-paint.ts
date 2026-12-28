import type { JSX } from 'solid-js';
import { type Finish, signalInks } from '../identity/finish';
import './rox-mark.css';

/** The colors as variables, so a theme change fades instead of replacing the
 * artwork. Set them on the mark's root with `markVars`. */
export const markPaint = {
  sky: 'var(--rox-mark-sky)',
  base: 'var(--rox-mark-base)',
  ink: 'var(--rox-mark-ink)',
  tones: [0, 1, 2, 3].map((i) => `var(--rox-mark-tone-${i})`),
  opacity: 'var(--rox-mark-opacity)',
  glow: 'var(--rox-mark-glow)',
  error: 'var(--rox-mark-error)',
  approval: 'var(--rox-mark-approval)',
} satisfies Finish;

export function markVars(finish: Finish): JSX.CSSProperties {
  const [a, b, c, d] = finish.tones ?? [];
  return {
    '--rox-mark-tone-0': a ?? finish.ink,
    '--rox-mark-tone-1': b ?? finish.ink,
    '--rox-mark-tone-2': c ?? finish.ink,
    '--rox-mark-tone-3': d ?? finish.ink,
    '--rox-mark-sky': finish.sky,
    '--rox-mark-base': finish.base,
    '--rox-mark-ink': finish.ink,
    '--rox-mark-opacity': String(finish.opacity),
    '--rox-mark-glow': String(finish.glow ?? 0.84),
    '--rox-mark-error': finish.error ?? signalInks.error,
    '--rox-mark-approval': finish.approval ?? signalInks.approval,
  };
}
