import { markdownToPlainText } from '@rox-one/lexical-core';
import type {
  BroughtProposal,
  DeclineScope,
  Later,
} from '@service-scheduled-action/generated/schemas';

/** When something put off comes back, the soonest first. */
export const LATER: readonly Later[] = ['two_hours', 'tomorrow', 'monday'];

/** How much the owner no longer wants, the least first. */
export const DECLINE_SCOPES: readonly DeclineScope[] = [
  'this',
  'similar',
  'kind',
];

/** What one message brought, in the order it names them. */
export function broughtIn(
  proposals: readonly BroughtProposal[],
  messageId: string
): BroughtProposal[] {
  // The server lists the newest first, and one message's own in its order.
  return proposals.filter((proposal) => proposal.messageId === messageId);
}

/** `proposals` with one of them answered. */
export function withAnswered(
  proposals: readonly BroughtProposal[],
  answered: BroughtProposal
): BroughtProposal[] {
  return proposals.map((proposal) =>
    proposal.id === answered.id ? answered : proposal
  );
}

/**
 * Whether the owner can take an answer back here. A whole kind is allowed
 * again where the kinds are chosen, in the bot's settings; what was asked for
 * is already on its way.
 */
export function canTakeBack(proposal: BroughtProposal): boolean {
  if (proposal.state === 'postponed') return true;
  return proposal.state === 'declined' && proposal.declined !== 'kind';
}

/**
 * The title of a proposal as its message shows it. The server escapes what
 * would become a link or code there.
 */
export function shownTitle(title: string): string {
  return markdownToPlainText(title)
    .replace(/\\([!-/:-@[-`{-~])/g, '$1')
    .trim();
}
