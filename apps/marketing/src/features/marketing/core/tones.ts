import type { SiteIconName } from './site-links';

/** The four colours of the parts of Rox, `--rx-<tone>` in site-tokens.css. */
export type Tone = 'mail' | 'task' | 'call' | 'doc';

/** Which colour a page takes, by the icon it opens with: messages are blue,
    work is green, meetings are orange, writing and thinking are violet. */
const TONES: Partial<Record<SiteIconName, Tone>> = {
  agent: 'doc',
  calendar: 'call',
  call: 'call',
  canvas: 'doc',
  crm: 'task',
  database: 'task',
  doc: 'doc',
  form: 'task',
  link: 'call',
  note: 'doc',
  review: 'task',
  routine: 'call',
  skill: 'doc',
  table: 'task',
  task: 'task',
};

export const toneOf = (icon: SiteIconName): Tone => TONES[icon] ?? 'mail';
