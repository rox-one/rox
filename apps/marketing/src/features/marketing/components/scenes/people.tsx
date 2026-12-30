import { RoxAppIcon } from '../RoxAppIcon';

/** Invented people. The same four appear in every scene. */
export const PEOPLE = {
  anna: { name: 'Анна', tone: 'blue' },
  mark: { name: 'Марк', tone: 'green' },
  lena: { name: 'Лена', tone: 'violet' },
  oleg: { name: 'Олег', tone: 'orange' },
} as const;
export type Person = keyof typeof PEOPLE;

/** The agent wears the app icon, which moves here as everywhere. */
export function AgentMark() {
  return <RoxAppIcon still size={20} />;
}
