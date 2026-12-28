import {
  createMenuOpen,
  setCreateMenuOpen,
} from '@app/features/command/Launcher';
import { APP_TOUR } from '@app/features/command/sidebar/tour';
import { useAnalytics } from '@app/lib/analytics/analytics-context';
import { t } from '@app/lib/i18n';
import { TOKENS } from '@core/hotkey/tokens';
import PlusIcon from '@icon/system/regular/plus.svg';
import { Button, cn } from '@ui';
import { tourTarget } from '@ui/components/Tour';
import { ACTION_GLYPH_SIZE, scaled } from './density-config';
import {
  isNavRow,
  NavButtonContent,
  navButton,
  navTooltipPlacement,
} from './nav-button';
import { useNavFrame } from './nav-frame';
import { NavGlyph } from './nav-glyph';

/** The outline marks the one action among the destinations without a filled
 * block of colour. The whole button stays the target. */
const CREATE_BOX = 26;

/** The rail and keyboard shortcut open the same desktop launcher. */
export const SidebarRailCreateButton = () => {
  const frame = useNavFrame();
  const analytics = useAnalytics();
  const createMenuTarget = tourTarget(APP_TOUR.createMenu);
  const row = () => isNavRow(frame) || frame.namedActions();
  const box = () => (frame.namedActions() ? ACTION_GLYPH_SIZE : CREATE_BOX);
  const outline = (on: boolean) =>
    on &&
    'bg-[var(--color-rail-create-bg)] text-[var(--color-rail-create-ink)] ring-1 ring-inset ring-[var(--color-rail-edge)]';

  return (
    <Button
      aria-label={t('nav.create')}
      {...navButton(frame, { action: true, named: frame.namedActions() })}
      tooltip={{
        content: t('nav.create'),
        placement: navTooltipPlacement(frame),
        hotkey: TOKENS.global.createCommand,
        // A named button already says all of it.
        disabled: frame.namedActions(),
      }}
      ref={createMenuTarget}
      aria-haspopup="dialog"
      aria-expanded={createMenuOpen()}
      data-sidebar-next-create=""
      onClick={() => {
        if (!createMenuOpen())
          analytics.track('create_menu_open', { from: 'sidebar' });
        setCreateMenuOpen((open) => !open);
      }}
    >
      {/* A row is outlined whole, a lone icon only around itself. */}
      <span
        aria-hidden="true"
        class={cn(
          'pointer-events-none absolute inset-0 rounded-[inherit]',
          outline(row())
        )}
      />
      <NavButtonContent
        frame={frame}
        action
        named={frame.namedActions()}
        caption={t('nav.create')}
        shortcut={[TOKENS.global.createCommand]}
        glyph={
          <span
            class={cn(
              'relative flex shrink-0 items-center justify-center rounded-lg',
              outline(!row())
            )}
            style={{ width: scaled(box()), height: scaled(box()) }}
          >
            <NavGlyph
              icon={PlusIcon}
              itemId="create"
              iconSet={frame.style().iconSet}
              size={ACTION_GLYPH_SIZE}
            />
          </span>
        }
      />
    </Button>
  );
};
