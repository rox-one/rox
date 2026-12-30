import { createSignal } from 'solid-js';
import { analytics } from '../../../app/utils/utilAnalytic';

export type DemoCase = 'support' | 'contract' | 'meeting';
// Shared by same-document CTAs only. No selection is made on the server.
export const [selectedDemo, selectDemo] = createSignal<DemoCase>();
type Milestone =
  | 'headline_seen'
  | 'case_selected'
  | 'source_opened'
  | 'draft_approved'
  | 'revision_requested'
  | 'continue';

export function experimentArm() {
  const arm = document.documentElement.dataset.roxHeadline;
  return arm === 'proof' || arm === 'team' ? arm : undefined;
}

// The application accepts closed enums only. No text, source or review data.
export function journeyPath(path: string, demo?: DemoCase) {
  const query = new URLSearchParams();
  if (demo) query.set('roxDemo', demo);
  const arm = experimentArm();
  if (arm) query.set('roxHeadline', arm);
  return query.size ? path + '?' + query : path;
}

export function recordDemo(event: Milestone, demo?: DemoCase) {
  const arm = experimentArm();
  if (event === 'case_selected' && demo) selectDemo(demo);
  const key = ['rox.demo.v1', arm ?? 'default', demo ?? 'home', event].join(
    '.'
  );
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch {
    // Private browsing must not block the interaction.
    return;
  }
  analytics.trackPosthog('rox_demo_' + event, { demo, arm });
}
