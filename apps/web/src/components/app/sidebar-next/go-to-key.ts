import { GO_TO_COMMAND_SCOPE } from '@app/constants/hotkeys';
import { leaveGoToLeader } from '@components/app/app-sidebar/go-to-leader';
import { registerHotkey } from '@core/hotkey/hotkeys';
import { type HotkeyToken, TOKENS } from '@core/hotkey/tokens';
import type { ValidHotkey } from '@core/hotkey/types';
import { type Component, type JSX, onCleanup } from 'solid-js';

/**
 * Gives a navigation button that is not a page of its own (a menu, a settings
 * page) an `r` shortcut while the button is on screen. Pages get theirs from
 * `buildSidebarLinks`. Returns the shortcut's tokens, for the tooltip.
 */
export function useGoToKey(args: {
  hotkey: ValidHotkey;
  hotkeyToken: HotkeyToken;
  description: () => string;
  icon: Component<JSX.SvgSVGAttributes<SVGSVGElement>>;
  run: () => void;
}): HotkeyToken[] {
  const registration = registerHotkey({
    hotkey: args.hotkey,
    scopeId: GO_TO_COMMAND_SCOPE,
    hotkeyToken: args.hotkeyToken,
    description: args.description,
    icon: args.icon,
    keyDownHandler: (event) => {
      event?.preventDefault();
      leaveGoToLeader();
      args.run();
      return true;
    },
    registrationType: 'add',
  });
  // The go-to scope outlives the button.
  onCleanup(() => registration.dispose());
  return [TOKENS.sidebar.goToLeader, args.hotkeyToken];
}
