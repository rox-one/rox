/** What a bot can bring its owner on its own, as the server names it. */
export const PROPOSAL_KINDS = [
  'scenario',
  'automation',
  'collection',
  'brief',
  'insight',
] as const;

export type ProposalKind = (typeof PROPOSAL_KINDS)[number];

/** When a bot looks for things to suggest, and what it may bring. */
export type InitiativePlan = {
  /** Once a day, when the owner's day starts. */
  onSchedule: boolean;
  /** After something reached the owner. */
  onEvents: boolean;
  /** At least one. */
  kinds: ProposalKind[];
  /** Hours in the owner's time zone; `untilHour` goes up to 24. */
  fromHour: number;
  untilHour: number;
  weekends: boolean;
  eventLooksADay: number;
};

export type Initiative = InitiativePlan & {
  enabled: boolean;
  /** No bot can look around on this server. */
  unavailable: boolean;
};

/** `kinds` with `kind` added or taken away, in the order they are shown. */
export function toggledKind(
  kinds: readonly ProposalKind[],
  kind: ProposalKind
): ProposalKind[] {
  return PROPOSAL_KINDS.filter((one) => kinds.includes(one) !== (one === kind));
}

const LOOKS_A_DAY = [1, 2, 3, 5, 10];

/** How many looks a day can be chosen, with the one that is saved. */
export function looksChoices(saved: number): number[] {
  return [...new Set([...LOOKS_A_DAY, saved])].sort((a, b) => a - b);
}

/** Whole hours from `first` to `last`, both included. */
export function hoursBetween(first: number, last: number): number[] {
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}
