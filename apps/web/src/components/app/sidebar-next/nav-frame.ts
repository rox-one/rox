import {
  enableRoxOverhaulNav,
  isFeatureEnabled,
} from '@core/constant/featureFlags';
import { createMediaQuery } from '@solid-primitives/media';
import { type Accessor, createContext, createMemo, useContext } from 'solid-js';
import {
  type LeftNavSpec,
  leftNavSpec,
  type TopNavSpec,
  topNavSpec,
} from './density-config';
import {
  DEFAULT_SIDEBAR_STYLE,
  type SidebarPosition,
  type SidebarStyle,
  useSidebarPrefs,
} from './use-sidebar-prefs';

/** Where a navigation button stands and how the person wants it drawn. */
export type NavFrame = {
  position: SidebarPosition;
  style: Accessor<SidebarStyle>;
  /** Sizes on the left rail. */
  left: Accessor<LeftNavSpec>;
  /** Sizes of the left rail's sections, shrunk where the window is low. */
  sections: Accessor<LeftNavSpec>;
  /** Sizes on the bar at the top. */
  top: Accessor<TopNavSpec>;
  /** Whether Create and Search on the bar say their name and key inside. */
  namedActions: Accessor<boolean>;
  /**
   * Whether Create and Search have a tooltip. Under a bar it would cover the
   * page's heading, so it shows only where no button has a name.
   */
  actionTooltips: Accessor<boolean>;
};

/** Below this width the bar's room goes to the sections. */
const NAMED_ACTIONS_MEDIA = '(min-width: 1024px)';

export const NavFrameContext = createContext<NavFrame>();

/**
 * The frame for a navigation at `position`. The rail stands in for a top bar
 * that failed, so the position is the caller's, not the saved one.
 */
export function createNavFrame(
  position: SidebarPosition,
  fit: (spec: LeftNavSpec) => LeftNavSpec = (spec) => spec
): NavFrame {
  const { prefs } = useSidebarPrefs();
  const style = createMemo(
    (): SidebarStyle =>
      isFeatureEnabled(enableRoxOverhaulNav) ? prefs() : DEFAULT_SIDEBAR_STYLE
  );
  const wide =
    position === 'top' ? createMediaQuery(NAMED_ACTIONS_MEDIA) : () => false;
  const left = createMemo(() => leftNavSpec(style()));
  return {
    position,
    style,
    left,
    sections: createMemo(() => fit(left())),
    top: createMemo(() => topNavSpec(style())),
    namedActions: () => wide() && style().labels !== 'none',
    actionTooltips: () => position === 'left' || style().labels === 'none',
  };
}

/** The surrounding navigation's frame, or a left rail's for a lone button. */
export function useNavFrame(): NavFrame {
  return useContext(NavFrameContext) ?? createNavFrame('left');
}
