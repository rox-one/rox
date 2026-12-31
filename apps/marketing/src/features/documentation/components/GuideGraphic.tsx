import { lazy, Match, onCleanup, onMount, Show, Switch } from 'solid-js';
import { DeferredDemo } from '../../marketing/components/DeferredDemo';
import type { HomepagePreviewKind } from '../../marketing/components/homepage/HomepageProductPreview';
import { SceneHost } from '../../marketing/components/scenes/SceneHost';
import { keepHeight } from '../../marketing/components/scenes/stills';
import '../../marketing/components/workspace-story.css';
import './guide-graphic.css';

const loadProduct = () =>
  import('../../marketing/components/homepage/HomepageProductPreview');
const ProductGraphic = lazy(loadProduct);
const loadWorkspace = () => import('./GuideWorkspaceGraphic');
const WorkspaceGraphic = lazy(loadWorkspace);
const loadTool = () => import('./GuideToolGraphic');
const ToolGraphic = lazy(loadTool);
const loadStories = () => import('../../marketing/components/scenes/stories');
const MentionedDocument = lazy(async () => ({
  default: (await loadStories()).CHANNEL_DOCUMENT_STORY,
}));
export type GuideGraphicKind =
  | HomepagePreviewKind
  | 'inbox'
  | 'search'
  | 'tags'
  | 'calendar'
  | 'canvas'
  | 'snippets';

/** The story grows while it plays; the text under it stays where it is. */
function DocumentStory() {
  let host!: HTMLDivElement;
  onMount(() => onCleanup(keepHeight(host)));
  return (
    <div ref={host} class="rs-host">
      <MentionedDocument />
    </div>
  );
}

/** The picture of a Russian guide. The kinds that fall through to English text
    are used by feature guides only, whose pictures the build leaves out. */
export function RussianGuideGraphic(props: {
  kind: GuideGraphicKind;
  label: string;
}) {
  return (
    <Switch fallback={<GuideGraphic {...props} lang="ru" />}>
      <Match when={props.kind === 'tasks'}>
        <figure class="guide-graphic guide-scene" aria-label={props.label}>
          <SceneHost id="task" />
        </figure>
      </Match>
      <Match when={props.kind === 'chat'}>
        <figure class="guide-graphic guide-scene" aria-label={props.label}>
          <DeferredDemo
            preload={loadStories}
            fallback={<div class="guide-scene-loading" />}
          >
            <DocumentStory />
          </DeferredDemo>
        </figure>
      </Match>
    </Switch>
  );
}

/** The guides and feature pages share the same illustrative product scenes. */
export function GuideGraphic(props: {
  kind: GuideGraphicKind;
  label: string;
  lang?: 'en' | 'ru';
}) {
  const workspaceKind = () => {
    const kind = props.kind;
    return kind === 'inbox' || kind === 'search' || kind === 'tags'
      ? kind
      : undefined;
  };
  const toolKind = () => {
    const kind = props.kind;
    return kind === 'calendar' || kind === 'canvas' || kind === 'snippets'
      ? kind
      : undefined;
  };
  const productKind = () => {
    const kind = props.kind;
    return kind === 'inbox' ||
      kind === 'search' ||
      kind === 'tags' ||
      kind === 'calendar' ||
      kind === 'canvas' ||
      kind === 'snippets'
      ? undefined
      : kind;
  };
  return (
    <figure
      class="guide-graphic"
      data-kind={props.kind}
      aria-label={props.label}
    >
      <DeferredDemo
        preload={
          workspaceKind() ? loadWorkspace : toolKind() ? loadTool : loadProduct
        }
        fallback={
          <div
            class="guide-graphic-loading"
            role="img"
            aria-label={props.label}
          />
        }
      >
        <Show when={workspaceKind()}>
          {(kind) => (
            <WorkspaceGraphic
              kind={kind()}
              label={props.label}
              lang={props.lang ?? 'en'}
            />
          )}
        </Show>
        <Show when={toolKind()}>{(kind) => <ToolGraphic kind={kind()} />}</Show>
        <Show when={productKind()}>
          {(kind) => <ProductGraphic kind={kind()} />}
        </Show>
      </DeferredDemo>
    </figure>
  );
}
