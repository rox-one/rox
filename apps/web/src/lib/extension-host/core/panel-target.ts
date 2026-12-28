/**
 * The object a package panel was opened on (`Host.ui.open(panel, target)`).
 * The URL keeps its type and id, so a reload, Back or a link shows the panel
 * on the same object. The title is user content: it stays in the history entry
 * and out of the URL.
 */
import type { ObjectRef } from '@rox-one/extension-sdk';
import { z } from 'zod';

const objectTypeSchema = z.enum([
  'document',
  'task',
  'project',
  'channel',
  'message',
  'email-thread',
  'file',
  'agent-session',
]);

/**
 * Asks for no object. An empty search would not do: a pane that already shows
 * the panel keeps its search unless the namespace is named.
 */
const NO_TARGET = 'none';

export const panelTargetSearch = {
  namespace: 'target',
  schema: z.object({
    type: objectTypeSchema.or(z.literal(NO_TARGET)).optional(),
    id: z.string().min(1).optional(),
  }),
  defaults: { type: undefined, id: undefined },
};

export type PanelTargetSearch = z.infer<typeof panelTargetSearch.schema>;

/** Names its object: an open pane can take a new target and keep its old state. */
export const panelTargetStateSchema = z.object({
  id: z.string(),
  title: z.string(),
});

export type PanelTargetState = z.infer<typeof panelTargetStateSchema>;

/** The search that opens a panel on `target`, or on nothing. */
export function panelTargetUpdate(target: ObjectRef | undefined) {
  const params: Record<string, string[]> = target
    ? { type: [target.type], id: [target.id] }
    : { type: [NO_TARGET] };
  return { [panelTargetSearch.namespace]: params };
}

/**
 * The target an open pane shows, or undefined when it was opened without one.
 * The id stands in for a title the pane no longer has.
 */
export function panelTargetOf(
  search: PanelTargetSearch,
  state: PanelTargetState | undefined
): ObjectRef | undefined {
  if (!search.type || search.type === NO_TARGET || !search.id) return undefined;
  return {
    type: search.type,
    id: search.id,
    title: (state?.id === search.id && state.title) || search.id,
  };
}
