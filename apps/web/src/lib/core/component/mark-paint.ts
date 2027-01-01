import type { JSX } from 'solid-js';
import { type Finish, signalInks } from '../identity/finish';
import './rox-mark.css';

/** The colors as variables, so a theme change fades instead of replacing the
 * artwork. Set them on the mark's root with `markVars`. */
export const markPaint = {
  sky: 'var(--rox-mark-sky)',
  base: 'var(--rox-mark-base)',
  ink: 'var(--rox-mark-ink)',
  tones: [
    'var(--rox-mark-tone-0)',
    'var(--rox-mark-tone-1)',
    'var(--rox-mark-tone-2)',
  ],
  opacity: 'var(--rox-mark-opacity)',
  glow: 'var(--rox-mark-glow)',
  error: 'var(--rox-mark-error)',
  approval: 'var(--rox-mark-approval)',
} satisfies Finish;

export function markVars(finish: Finish): JSX.CSSProperties {
  const { ink } = finish;
  const [stem, bowl, leg] = finish.tones ?? [ink, ink, ink];
  return {
    '--rox-mark-tone-0': stem,
    '--rox-mark-tone-1': bowl,
    '--rox-mark-tone-2': leg,
    '--rox-mark-sky': finish.sky,
    '--rox-mark-base': finish.base,
    '--rox-mark-ink': finish.ink,
    '--rox-mark-opacity': String(finish.opacity),
    '--rox-mark-glow': String(finish.glow ?? 0.84),
    '--rox-mark-error': finish.error ?? signalInks.error,
    '--rox-mark-approval': finish.approval ?? signalInks.approval,
  };
}
