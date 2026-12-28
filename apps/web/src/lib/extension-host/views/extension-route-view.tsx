import {
  createSearchParams,
  useParams,
  useRouteState,
} from '@app/lib/split-router';
import { extensionViewRoute } from '@app/routes/routes';
import {
  usePageViewTracking,
  withAuth,
} from '@components/app/split-layout/split-router/app-route-shell';
import { SplitPanel } from '@components/app/split-panel';
import { panelTargetOf, panelTargetSearch } from '../core/panel-target';
import { ExtensionViewPane } from './extension-view-pane';

/**
 * `/ext/:extensionId/:viewId`: one package panel view as a page. Closed to
 * agents in v0.1 (lead decision 15): the route has no `OPEN_TO_AGENTS`. A
 * disabled package or unknown view shows the "off" state.
 */
export const ExtensionRouteView = withAuth(() => {
  usePageViewTracking('extension-view');
  const params = useParams<{ extensionId?: string; viewId?: string }>();
  const [search] = createSearchParams(panelTargetSearch);
  const state = useRouteState(extensionViewRoute);
  return (
    <SplitPanel.Root>
      <SplitPanel.Body>
        <ExtensionViewPane
          params={{
            extension: params.extensionId ?? '',
            view: params.viewId ?? '',
          }}
          target={panelTargetOf(search, state())}
        />
      </SplitPanel.Body>
    </SplitPanel.Root>
  );
});
