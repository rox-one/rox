/** Invented people. The same four appear in every scene. */
export const PEOPLE = {
  anna: { name: 'Анна', tone: 'blue' },
  mark: { name: 'Марк', tone: 'green' },
  lena: { name: 'Лена', tone: 'violet' },
  oleg: { name: 'Олег', tone: 'orange' },
} as const;
export type Person = keyof typeof PEOPLE;

/** The app icon as the agent's face, still. */
export function AgentMark() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M6 18V6h8.5a3.4 3.4 0 0 1 0 6.8H6m6.8 0L18 18"
        stroke="currentColor"
        stroke-width="2.4"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  );
}
