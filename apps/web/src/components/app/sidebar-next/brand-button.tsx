import { useAnalytics } from '@app/lib/analytics/analytics-context';
import { t } from '@app/lib/i18n';
import { globalSplitManager } from '@app/signal/splitLayout';
import { navigateToSidebarView } from '@components/app/app-sidebar/sidebar';
import { useSplitLayout } from '@components/app/split-layout/layout';
import { RoxLiveMark } from '@core/component/RoxLiveMark';
import { roxOverview } from '@core/rox-activity';
import { roxStageLabel } from '@core/rox-activity/label';
import { Button } from '@ui';
import { scaled } from './density-config';
import {
  isNavRow,
  NavButtonContent,
  navButton,
  navTooltipPlacement,
} from './nav-button';
import { useNavFrame } from './nav-frame';

/**
 * The Rox mark at the head of the navigation. It shows what Rox is doing
 * across all sessions and opens Home, like a product's logo does on the web.
 */
export const BrandButton = () => {
  const frame = useNavFrame();
  const analytics = useAnalytics();
  const layout = useSplitLayout();

  /** Larger than the glyphs around it, within the narrowest button. */
  const markSize = () => (isNavRow(frame) ? 22 : 26);

  const status = () => {
    const view = roxOverview();
    const stage = roxStageLabel(view.stage);
    if (view.active + view.approvals + view.errors + view.queued < 2)
      return stage;
    return t('nav.roxCounts', {
      stage,
      active: view.active,
      approvals: view.approvals,
      errors: view.errors,
      queued: view.queued,
    });
  };

  const openHome = (event: MouseEvent) => {
    analytics.track('sidebar_click', { view: 'home', source: 'logo' });
    navigateToSidebarView({
      viewId: 'home',
      shiftKey: event.shiftKey,
      openWithSplit: layout.openWithSplit,
      referredFrom: 'sidebar',
    });
    globalSplitManager()?.returnFocus();
  };

  return (
    <Button
      aria-label={t('nav.roxHome')}
      aria-description={status()}
      {...navButton(frame, { action: true })}
      tooltip={{
        content: t('nav.roxNav', { action: t('nav.roxHome'), stage: status() }),
        placement: navTooltipPlacement(frame),
      }}
      data-sidebar-next-item="brand"
      onClick={openHome}
    >
      <NavButtonContent
        frame={frame}
        action
        caption="Rox"
        glyph={
          <span
            class="flex shrink-0 [&>svg]:size-full"
            style={{ width: scaled(markSize()), height: scaled(markSize()) }}
          >
            <RoxLiveMark />
          </span>
        }
      />
    </Button>
  );
};
