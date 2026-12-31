import { formatLocale, t } from '@app/lib/i18n';
import { fireAndForget } from '@core/util/fireAndForget';
import { OwnerLabel } from '@entity/owner/owner-display';
import { Button } from '@ui';
import { createSignal, For, Show } from 'solid-js';
import { AccessLevelSelect } from '../components/AccessLevelSelect';
import { LEVEL_LABELS } from '../components/access-level-labels';
import type { SharingSource } from '../context/contracts';
import type { AccessLevel, AccessRequest } from '../core/types';

const inSentence = (label: string) => label.toLocaleLowerCase(formatLocale());

function ReviewRow(props: { request: AccessRequest; source: SharingSource }) {
  const [level, setLevel] = createSignal(props.request.requestedLevel);
  const resolve = async (granted: AccessLevel | null) => {
    try {
      await props.source.resolve(props.request, granted);
    } catch {
      /* Preserve the row; source reports the failure. */
    }
  };
  return (
    <div class="flex flex-wrap items-center justify-between gap-3 py-2">
      <div class="min-w-0">
        <OwnerLabel ownerId={props.request.requesterId} />
        <p class="text-xs text-ink-muted">
          {t('accessRequests.requestedOn', {
            level: inSentence(LEVEL_LABELS[props.request.requestedLevel]),
            date: new Date(props.request.createdAt).toLocaleDateString(
              formatLocale()
            ),
          })}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <AccessLevelSelect
          label={t('accessRequests.levelToGrant')}
          value={level()}
          levels={props.source.state()?.supportedLevels ?? []}
          onChange={setLevel}
          disabled={props.source.busy()}
        />
        <Button
          size="sm"
          variant="secondary"
          disabled={props.source.busy()}
          onClick={() => fireAndForget(resolve(level()), 'access-requests')}
        >
          {t('accessRequests.grantAccess')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={props.source.busy()}
          onClick={() => fireAndForget(resolve(null), 'access-requests')}
        >
          {t('accessRequests.deny')}
        </Button>
      </div>
    </div>
  );
}

export function PermissionRequestsView(props: { source: SharingSource }) {
  return (
    <Show
      when={
        props.source.state()?.canReview &&
        (props.source.state()?.pendingCount ?? 0) > 0
      }
    >
      <section
        aria-label={t('accessRequests.requests')}
        class="border-b border-edge p-4 text-sm"
        data-permission-requests
      >
        <h3 class="font-medium mb-2">
          {t('accessRequests.requestsCount', {
            count: props.source.state()?.pendingCount ?? 0,
          })}
        </h3>
        <For each={props.source.state()?.requests.map((request) => request.id)}>
          {(id) => (
            <Show
              when={props.source
                .state()
                ?.requests.find((request) => request.id === id)}
            >
              {(request) => (
                <ReviewRow request={request()} source={props.source} />
              )}
            </Show>
          )}
        </For>
        <Show
          when={
            (props.source.state()?.pendingCount ?? 0) >
            (props.source.state()?.requests.length ?? 0)
          }
        >
          <div class="flex gap-2">
            <Button variant="ghost" size="sm" onClick={props.source.firstPage}>
              {t('accessRequests.firstPage')}
            </Button>
            <Show when={props.source.state()?.nextOffset != null}>
              <Button variant="ghost" size="sm" onClick={props.source.nextPage}>
                {t('accessRequests.moreRequests')}
              </Button>
            </Show>
          </div>
        </Show>
      </section>
    </Show>
  );
}
