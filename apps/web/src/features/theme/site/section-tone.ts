/**
 * The four colors that the public site gives to kinds of work: letters and
 * people, tasks, time and calls, and documents. What has none, such as agents,
 * takes the accent of the theme. The colors themselves are in site.css.
 */
export type SectionTone = 'mail' | 'task' | 'call' | 'doc';

const SECTION_TONES: Readonly<Record<string, SectionTone>> = {
  // Sections
  mail: 'mail',
  'email-compose': 'mail',
  channels: 'mail',
  'channel-compose': 'mail',
  contacts: 'mail',
  companies: 'mail',
  tasks: 'task',
  'tasks-projects': 'task',
  'task-compose': 'task',
  'initiative-view': 'task',
  reviews: 'task',
  calendar: 'call',
  'calendar-search': 'call',
  'calendar-event-compose': 'call',
  'booking-links': 'call',
  calls: 'call',
  documents: 'doc',
  'document-compose': 'doc',
  folders: 'doc',
  kb: 'doc',
  skills: 'doc',
  'skill-compose': 'doc',
  // Opened items
  email: 'mail',
  channel: 'mail',
  contact: 'mail',
  company: 'mail',
  task: 'task',
  initiative: 'task',
  pr: 'task',
  call: 'call',
  project: 'doc',
  skill: 'doc',
  snippet: 'doc',
  pdf: 'doc',
  code: 'doc',
  canvas: 'doc',
  spreadsheet: 'doc',
  database: 'doc',
  form: 'doc',
  write: 'doc',
  md: 'doc',
};

/** The color of what a pane shows: a section by its id, an item by its kind. */
export function sectionTone(content: {
  type: string;
  id: string;
}): SectionTone | undefined {
  const key = content.type === 'component' ? content.id : content.type;
  return Object.hasOwn(SECTION_TONES, key) ? SECTION_TONES[key] : undefined;
}
