import { t } from '@app/lib/i18n';
import { ExternalMedia } from '@core/component/ExternalMedia';
import { Card } from '@ui';
import { Show } from 'solid-js';
import type { WidgetOf } from '../view';
import { isSafeHttpsUrl } from './helpers';

export type ImageWidgetProps = Omit<WidgetOf<'image'>, 'type'>;

export function ImageWidget(props: ImageWidgetProps) {
  const safeUrl = () => (isSafeHttpsUrl(props.url) ? props.url : undefined);

  return (
    <Show
      when={safeUrl()}
      fallback={
        <Card
          variant="outlined"
          class="p-3"
          data-testid="dynamic-ui-image-blocked"
        >
          <span class="text-ink-muted text-xs">
            {t('agentCards.imageBlocked')}
          </span>
        </Card>
      }
    >
      {(url) => (
        <ExternalMedia
          kind="image"
          media={{ srcType: 'url', url: url() }}
          alt={props.alt}
        >
          {() => (
            <figure
              class="overflow-hidden rounded-xl border border-edge-muted bg-surface"
              data-testid="dynamic-ui-image"
            >
              <img
                src={url()}
                alt={props.alt}
                loading="lazy"
                referrerPolicy="no-referrer"
                class="max-h-96 w-full object-contain"
              />
              <Show when={props.caption}>
                {(caption) => (
                  <figcaption class="border-t border-edge-muted px-3 py-1.5 text-xs text-ink-muted">
                    {caption()}
                  </figcaption>
                )}
              </Show>
            </figure>
          )}
        </ExternalMedia>
      )}
    </Show>
  );
}
