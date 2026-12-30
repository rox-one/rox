import { ReactiveMap } from '@solid-primitives/map';
import { $getNodeByKey, type LexicalNode, type NodeKey } from 'lexical';
import { createContext, type ParentProps, useContext } from 'solid-js';
import { LexicalWrapperContext } from './LexicalWrapperContext';

/** Whether an agent wrote any of the `fields` this node shows. */
export type $WrittenByAgent = (
  node: LexicalNode,
  fields: Readonly<Record<string, unknown>>
) => boolean;

type AgentContentScope = {
  $writtenByAgent: $WrittenByAgent;
  /** What the reader pressed, kept while nodes re-render or move. */
  pressed: ReactiveMap<string, true>;
};

const AgentContentContext = createContext<AgentContentScope>();

/**
 * For an editor people and agents share: addresses outside Rox that an agent
 * wrote wait for a press, while a person's load as they always did.
 */
export function AgentContentProvider(
  props: ParentProps<{
    $writtenByAgent: $WrittenByAgent;
    /** Lets the host see what the reader pressed. */
    pressed?: ReactiveMap<string, true>;
  }>
) {
  const scope: AgentContentScope = {
    $writtenByAgent: (node, fields) => props.$writtenByAgent(node, fields),
    pressed: props.pressed ?? new ReactiveMap(),
  };
  return (
    <AgentContentContext.Provider value={scope}>
      {props.children}
    </AgentContentContext.Provider>
  );
}

/** Undefined in an editor that only its own person writes in. */
export function useAgentContent() {
  const scope = useContext(AgentContentContext);
  const editor = useContext(LexicalWrapperContext)?.editor;
  if (!scope || !editor) return undefined;
  return {
    pressed: scope.pressed,
    $writtenByAgent: scope.$writtenByAgent,
    writtenByAgent: (
      key: NodeKey,
      fields: Readonly<Record<string, unknown>>
    ): boolean =>
      editor.getEditorState().read(
        () => {
          const node = $getNodeByKey(key);
          return node !== null && scope.$writtenByAgent(node, fields);
        },
        { editor }
      ),
  };
}
