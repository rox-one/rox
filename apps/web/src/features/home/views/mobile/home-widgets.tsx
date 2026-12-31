import { t } from '@app/lib/i18n';
import { Popover } from '@kobalte/core/popover';
import { cn } from '@ui';
import { HomeWidgetFrame } from '../../bento/HomeWidgetFrame';
import type { HomeWidgetParts } from '../../context/home-widget-parts';

export const mobileHomeWidgets: HomeWidgetParts = {
  Hint: (props) => (
    <Popover modal={false} gutter={6}>
      <Popover.Trigger
        type="button"
        aria-label={props.label}
        class={props.triggerClass}
      >
        {props.children}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content class={cn(props.contentClass, 'z-action-menu')}>
          {props.content}
        </Popover.Content>
      </Popover.Portal>
    </Popover>
  ),
  AskKeys: () => null,
  Shortcuts: () => (
    <HomeWidgetFrame id="shortcuts">
      <p class="px-2 py-2 text-sm text-ink-muted">{t('home.shortcutsTouch')}</p>
    </HomeWidgetFrame>
  ),
  VideoLessons: () => (
    <HomeWidgetFrame id="video-lessons">
      <p class="px-2 py-2 text-sm text-ink-muted">{t('home.videosTouch')}</p>
    </HomeWidgetFrame>
  ),
  draggable: false,
};
