import { createSupportLink } from '@app/features/video-tutorials/primitives/create-support-link';
import { t } from '@app/lib/i18n';
import { TOKENS } from '@core/hotkey/tokens';
import { openExternalUrl } from '@core/util/url';
import CalendarIcon from '@icon/system/regular/calendar-blank.svg';
import ChatIcon from '@icon/system/regular/chat-circle.svg';
import EmailIcon from '@icon/system/regular/envelope-simple.svg';
import QuestionIcon from '@icon/system/regular/question.svg';
import { Dropdown } from '@ui';
import { createSignal, Show } from 'solid-js';
import { ACTION_GLYPH_SIZE } from './density-config';
import { useGoToKey } from './go-to-key';
import {
  NavButtonContent,
  navButton,
  navMenuPlacement,
  navTooltipPlacement,
} from './nav-button';
import { useNavFrame } from './nav-frame';
import { NavGlyph } from './nav-glyph';

const DEMO_URL =
  'https://rox.one/app/book/6de4003c-15e4-549f-b5a9-0e930bbf56e4/macro-demo';
const SUPPORT_EMAIL = 'support@rox.one';

/** The rail's question-mark button: ways to reach the Rox team. */
export function HelpMenu() {
  const support = createSupportLink();
  const frame = useNavFrame();
  const [open, setOpen] = createSignal(false);
  const shortcut = useGoToKey({
    hotkey: '9',
    hotkeyToken: TOKENS.sidebar.goTo.help,
    description: () => t('nav.goTo', { label: t('nav.help') }),
    icon: QuestionIcon,
    run: () => setOpen(true),
  });

  return (
    <Dropdown
      placement={navMenuPlacement(frame, 'end')}
      gutter={6}
      open={open()}
      onOpenChange={setOpen}
    >
      <Dropdown.Trigger
        aria-label={t('nav.help')}
        {...navButton(frame, { action: true })}
        tooltip={{
          content: t('nav.help'),
          placement: navTooltipPlacement(frame),
          hotkey: shortcut,
        }}
        data-sidebar-next-item="help"
      >
        <NavButtonContent
          frame={frame}
          action
          caption={t('nav.help')}
          shortcut={shortcut}
          glyph={
            <NavGlyph
              icon={QuestionIcon}
              itemId="help"
              iconSet={frame.style().iconSet}
              isometricLook={frame.style().isometricLook}
              size={ACTION_GLYPH_SIZE}
            />
          }
        />
      </Dropdown.Trigger>
      <Dropdown.Content class="min-w-56">
        <Dropdown.Group>
          <Show when={support.channelId()}>
            {(channelId) => (
              <Dropdown.Item
                class="gap-2"
                onSelect={() => support.open(channelId())}
              >
                <ChatIcon class="size-4 shrink-0 text-ink-muted" />
                {t('nav.helpMessage')}
              </Dropdown.Item>
            )}
          </Show>
          <Dropdown.Item
            class="gap-2"
            onSelect={() => openExternalUrl(DEMO_URL)}
          >
            <CalendarIcon class="size-4 shrink-0 text-ink-muted" />
            {t('nav.helpCall')}
          </Dropdown.Item>
          <Dropdown.Item
            class="gap-2"
            onSelect={() => openExternalUrl(`mailto:${SUPPORT_EMAIL}`)}
          >
            <EmailIcon class="size-4 shrink-0 text-ink-muted" />
            {t('nav.helpEmail', { email: SUPPORT_EMAIL })}
          </Dropdown.Item>
        </Dropdown.Group>
      </Dropdown.Content>
    </Dropdown>
  );
}
