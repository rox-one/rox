import { t } from '@app/lib/i18n';
import {
  InertTextContext,
  useExternalContent,
} from '@core/component/LexicalMarkdown/context/ExternalContentContext';
import {
  isExternalMedia,
  type MediaReference,
  mediaHost,
} from '@core/util/externalMedia';
import VideoIcon from '@icon/system/regular/file-video.svg';
import ImageIcon from '@icon/system/regular/image.svg';
import { Button } from '@ui';
import { type JSX, Show, useContext } from 'solid-js';

/**
 * Shows an image or video from outside Rox only once the reader asks for it,
 * where the surface's text loads external content on press. Rox's own files,
 * and every file on an `automatic` surface, show at once.
 */
export function ExternalMedia(props: {
  kind: 'image' | 'video';
  media: MediaReference;
  alt?: string;
  /** Inside a link: the press follows the link, so only the text shows. */
  linked?: boolean;
  children: () => JSX.Element;
}) {
  const external = useExternalContent();
  const inert = useContext(InertTextContext);
  const shown = () =>
    external.automatic ||
    !isExternalMedia(props.media) ||
    external.pressed.has(props.media.url);
  const host = () => mediaHost(props.media.url);
  const label = () => {
    const alt = props.alt?.trim();
    const params = { host: host() };
    const action =
      props.kind === 'video'
        ? t('markdownImage.loadVideo', params)
        : t('markdownImage.loadImage', params);
    return alt ? `${alt} · ${action}` : action;
  };

  return (
    <Show
      when={shown()}
      fallback={
        <Show
          when={!props.linked && !inert}
          fallback={<span>{props.alt?.trim() || host()}</span>}
        >
          <Button
            data-external-media={props.kind}
            variant="secondary"
            size="sm"
            class="my-1 max-w-full align-middle"
            tooltip={props.media.url}
            // Native: an editor's shell stops clicks before Solid's delegated ones.
            on:click={(event: MouseEvent) => {
              event.preventDefault();
              event.stopPropagation();
              external.pressed.set(props.media.url, true);
            }}
          >
            <Show
              when={props.kind === 'video'}
              fallback={<ImageIcon class="size-3.5 shrink-0" />}
            >
              <VideoIcon class="size-3.5 shrink-0" />
            </Show>
            <span class="truncate">{label()}</span>
          </Button>
        </Show>
      }
    >
      {props.children()}
    </Show>
  );
}
