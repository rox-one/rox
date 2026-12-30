import { AgentContentProvider } from '@core/component/LexicalMarkdown/context/AgentContentContext';
import { $isQuoteNode } from '@lexical/rich-text';
import { $findMatchingParent } from '@lexical/utils';
import { $isClassedBlockNode } from '@rox-one/lexical-core/nodes/ClassedBlockNode';
import { $isHtmlRenderNode } from '@rox-one/lexical-core/nodes/HtmlRenderNode';
import { ReactiveMap } from '@solid-primitives/map';
import type { LexicalNode } from 'lexical';
import type { ParentProps } from 'solid-js';

const QUOTE_CLASSES = ['rox_quote', 'gmail_quote'];

/** Whether this node belongs to the email a reply or forward quotes. */
function $isQuotedEmail(node: LexicalNode): boolean {
  return (
    $findMatchingParent(
      node,
      (parent) =>
        $isHtmlRenderNode(parent) ||
        $isQuoteNode(parent) ||
        ($isClassedBlockNode(parent) &&
          QUOTE_CLASSES.some((name) => parent.__classes.includes(name)))
    ) !== null
  );
}

/**
 * Pictures from other sites in the email a composer quotes wait for one press,
 * which shows all of them, as in the message itself. The person's own load at
 * once, and what is sent does not depend on the press.
 */
export function QuotedPictures(props: ParentProps) {
  const pressed = new ReactiveMap<string, true>();
  return (
    <AgentContentProvider
      $writtenByAgent={(node) => pressed.size === 0 && $isQuotedEmail(node)}
      pressed={pressed}
    >
      {props.children}
    </AgentContentProvider>
  );
}
