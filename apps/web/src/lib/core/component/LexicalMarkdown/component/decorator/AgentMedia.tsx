import { ExternalMedia } from '@core/component/ExternalMedia';
import type { MediaReference } from '@core/util/externalMedia';
import type {
  ImageDecoratorProps,
  VideoDecoratorProps,
} from '@rox-one/lexical-core';
import type { NodeKey } from 'lexical';
import { createMemo, type JSX, Show } from 'solid-js';
import { useAgentContent } from '../../context/AgentContentContext';
import { ExternalContent } from '../../context/ExternalContentContext';
import { MarkdownImage } from './MarkdownImage';
import { MarkdownVideo } from './MarkdownVideo';

/** Holds an image or video from outside Rox until a press, if an agent put it here. */
function AgentMedia(props: {
  kind: 'image' | 'video';
  nodeKey: NodeKey;
  media: MediaReference;
  alt?: string;
  children: () => JSX.Element;
}) {
  const agentContent = useAgentContent();
  const waits = createMemo(
    () =>
      agentContent?.writtenByAgent(props.nodeKey, {
        srcType: props.media.srcType,
        url: props.media.url,
        id: props.media.id,
      }) ?? false
  );
  return (
    <Show when={waits()} fallback={props.children()}>
      <ExternalContent policy="on-press" pressed={agentContent?.pressed}>
        <ExternalMedia kind={props.kind} media={props.media} alt={props.alt}>
          {props.children}
        </ExternalMedia>
      </ExternalContent>
    </Show>
  );
}

/** An editor's image node. */
export function EditorImage(props: ImageDecoratorProps) {
  return (
    <AgentMedia
      kind="image"
      nodeKey={props.key}
      media={{ srcType: props.srcType, url: props.url, id: props.id }}
      alt={props.alt}
    >
      {() => <MarkdownImage {...props} />}
    </AgentMedia>
  );
}

/** An editor's video node. */
export function EditorVideo(props: VideoDecoratorProps) {
  return (
    <AgentMedia
      kind="video"
      nodeKey={props.key}
      media={{ srcType: props.srcType, url: props.url, id: props.id }}
    >
      {() => <MarkdownVideo {...props} />}
    </AgentMedia>
  );
}
