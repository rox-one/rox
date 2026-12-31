import { refreshBookingLinkResult } from '@app/features/scheduling/queries/agent-sync';
import { formatLocale, t } from '@app/lib/i18n';

import { formatDuration } from '@core/util/duration';
import { fireAndForget } from '@core/util/fireAndForget';
import Link from '@icon/system/regular/link.svg';
import type { BookingLinkResult } from '@service-cognition/generated/tools/types';
import { createEffect, createSignal, For } from 'solid-js';
import { BaseTool } from './BaseTool';
import { Tool } from './Tool';
import { createToolRenderer, type RenderContext } from './ToolRenderer';

function LinkCard(props: {
  label: string;
  links?: BookingLinkResult[];
  status?: string;
  renderContext: RenderContext['renderContext'];
}) {
  const [expanded, setExpanded] = createSignal(true);
  return (
    <BaseTool
      icon={Link}
      type="call"
      renderContext={props.renderContext}
      response={
        expanded() && props.links ? (
          <Tool.List>
            <For each={props.links}>
              {(link) => (
                <Tool.ListItem icon={<Link class="size-4" />}>
                  <div class="min-w-0 text-xs">
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noreferrer"
                      class="break-words text-accent hover:underline"
                    >
                      {link.draft.event.title}
                    </a>
                    <p class="mt-1 text-ink-muted">
                      {formatDuration(
                        link.draft.event.durationMinutes,
                        formatLocale()
                      )}{' '}
                      ·{' '}
                      {link.draft.event.enabled
                        ? t('chatTools.acceptingBookings')
                        : t('chatTools.bookingsPaused')}{' '}
                      · {link.draft.schedule.timeZone}
                    </p>
                    <p class="mt-1 break-all text-ink-muted">{link.url}</p>
                  </div>
                </Tool.ListItem>
              )}
            </For>
          </Tool.List>
        ) : undefined
      }
    >
      <span class="min-w-0 flex-1">{props.label}</span>
      <Tool.ResultToggle
        expanded={expanded()}
        onToggle={() => setExpanded((value) => !value)}
        showToggle={!!props.links?.length}
        status={
          props.status ??
          (props.links
            ? t('chatTools.links', { count: props.links.length })
            : undefined)
        }
      />
    </BaseTool>
  );
}
export const listBookingLinksHandler = createToolRenderer({
  name: 'ListBookingLinks',
  render: (ctx) => (
    <LinkCard
      label={t('chatTools.bookingLinks')}
      links={ctx.response?.data.links}
      renderContext={ctx.renderContext}
    />
  ),
});

function mutationHandler(name: 'CreateBookingLink' | 'EditBookingLink') {
  return createToolRenderer({
    name,
    handleResponse: (ctx) => refreshBookingLinkResult(ctx.tool.data),
    render: (ctx) => {
      const saved = () => ctx.response?.data;
      // Agent sessions render folded tool results without the legacy stream callback.
      // Synchronize the external query cache too; revision checks skip old history.
      createEffect(() => {
        const result = saved();
        if (result)
          fireAndForget(refreshBookingLinkResult(result), 'ai-booking-links');
      });
      return (
        <LinkCard
          label={
            name === 'CreateBookingLink'
              ? t('chatTools.createBookingLink')
              : t('chatTools.editBookingLink')
          }
          links={saved() ? [saved()!] : undefined}
          status={saved() ? t('chatTools.saved') : undefined}
          renderContext={ctx.renderContext}
        />
      );
    },
  });
}
export const createBookingLinkHandler = mutationHandler('CreateBookingLink');
export const editBookingLinkHandler = mutationHandler('EditBookingLink');
