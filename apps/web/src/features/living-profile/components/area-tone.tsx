import type { ProfileArea } from '../core/route';

/** An area's own colour. Text stays in ink: some of these are too light. */
export const AREA_TONE: Record<
  ProfileArea,
  { dot: string; line: string; flow: string }
> = {
  work: { dot: 'bg-blue', line: 'stroke-blue', flow: 'fill-blue' },
  goals: { dot: 'bg-violet', line: 'stroke-violet', flow: 'fill-violet' },
  projects: { dot: 'bg-purple', line: 'stroke-purple', flow: 'fill-purple' },
  people: { dot: 'bg-pink', line: 'stroke-pink', flow: 'fill-pink' },
  rhythm: { dot: 'bg-orange', line: 'stroke-orange', flow: 'fill-orange' },
  voice: { dot: 'bg-amber', line: 'stroke-amber', flow: 'fill-amber' },
  decisions: { dot: 'bg-lime', line: 'stroke-lime', flow: 'fill-lime' },
  rules: { dot: 'bg-green', line: 'stroke-green', flow: 'fill-green' },
  skills: { dot: 'bg-teal', line: 'stroke-teal', flow: 'fill-teal' },
  tools: { dot: 'bg-cyan', line: 'stroke-cyan', flow: 'fill-cyan' },
  promises: { dot: 'bg-red', line: 'stroke-red', flow: 'fill-red' },
  interests: { dot: 'bg-yellow', line: 'stroke-yellow', flow: 'fill-yellow' },
};
