import { t } from '@app/lib/i18n';
import { HoverCard } from '@core/component/HoverCard';
import { getNormalizedKeyString } from '@ui/components/Hotkey';
import {
  ShortcutsWidget,
  VideoLessonsWidget,
} from '../bento/widgets/LearningWidgets';
import type { HomeWidgetParts } from '../context/home-widget-parts';

export const homeWidgets: HomeWidgetParts = {
  Hint: (props) => (
    <HoverCard
      trigger={props.children}
      triggerAs="button"
      triggerAriaLabel={props.label}
      triggerClass={props.triggerClass}
      content={<div class={props.contentClass}>{props.content}</div>}
      placement="bottom-start"
      openDelay={250}
      closeDelay={200}
      gutter={6}
      overflowPadding={16}
      flip
      fitViewport
      keepOpenOnTriggerPress
      keyboard
    />
  ),
  AskKeys: () => (
    <span class="text-xs text-ink-muted">
      {t('home.askKeys', {
        keys: getNormalizedKeyString({
          shortcut: 'cmd+enter',
          showPlus: true,
        }),
      })}
    </span>
  ),
  Shortcuts: ShortcutsWidget,
  VideoLessons: VideoLessonsWidget,
  draggable: true,
};
