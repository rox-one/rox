import { t } from '@app/lib/i18n';
import { MobileDrawer } from '@components/app/mobile/MobileDrawer';
import { SwipableRowProvider } from '@components/app/mobile/SwipableRow';
import { touchHandler } from '@core/directive/touchHandler';
import {
  type EmailEntity,
  InlineEntity,
  ListEntity,
  ListEntityNoopMetadataProvider,
  ListLayoutProvider,
} from '@entity';
import CheckIcon from '@icon/system/regular/check.svg';
import { cn } from '@ui';
import { createMemo, createSignal, For, Show } from 'solid-js';
import { SkillsShortcutCallout } from '../onboarding/components/skills-shortcut-callout';

const CURRENT_USER_ID = 'macro|current@example.com';

const mockEmail = (
  id: string,
  minutesAgo: number,
  senderName: string,
  senderEmail: string,
  subject: string,
  snippet: string
): EmailEntity => {
  const ts = new Date(Date.now() - minutesAgo * 60_000);
  return {
    type: 'email',
    id,
    name: subject,
    ownerId: CURRENT_USER_ID,
    isRead: false,
    isDraft: false,
    isImportant: false,
    done: false,
    senderName,
    senderEmail,
    snippet,
    participants: [{ email: senderEmail, name: senderName }],
    createdAt: ts,
    updatedAt: ts,
  };
};

/** A believable inbox for the onboarding preview — a mix of a colleague ask, an
 *  automated notification, a personal note, and a receipt. Purely local mock
 *  data; senders are other people so they render as the row identity. */
const mockEmails = (): EmailEntity[] => [
  mockEmail(
    'onboarding_email_1',
    9,
    t('mobileOnboarding.exampleColleague'),
    'sarah.kim@figma.com',
    t('mobileOnboarding.exampleColleagueSubject'),
    t('mobileOnboarding.exampleColleagueText')
  ),
  mockEmail(
    'onboarding_email_3',
    3 * 60,
    t('mobileOnboarding.exampleFamily'),
    'robert.harlow@gmail.com',
    t('mobileOnboarding.exampleFamilySubject'),
    t('mobileOnboarding.exampleFamilyText')
  ),
  mockEmail(
    'onboarding_email_4',
    22 * 60,
    'Streep',
    'receipts@streep.com',
    t('mobileOnboarding.exampleReceiptSubject'),
    t('mobileOnboarding.exampleReceiptText')
  ),
];

type DrawerAction = {
  label: string;
  destructive?: boolean;
  onClick: () => void;
};
type DrawerActionGroup = { label?: string; items: DrawerAction[] };

/**
 * Onboarding inbox step — a hands-on inbox preview. Renders the real soup-view
 * email row (`ListEntity`) with mocked data so the new user can try the two
 * core gestures before entering the app: swipe left to mark done, and
 * long-press to open an action drawer. All state is local; nothing hits the
 * network.
 */
export function OnboardingInbox() {
  const [doneIds, setDoneIds] = createSignal<readonly string[]>([]);
  const examples = createMemo(mockEmails);
  const emails = createMemo(() =>
    examples().filter((email) => !doneIds().includes(email.id))
  );
  const [drawerEmail, setDrawerEmail] = createSignal<EmailEntity | null>(null);
  const [listRef, setListRef] = createSignal<HTMLElement>();

  const markDone = (id: string) => setDoneIds((prev) => [...prev, id]);

  const closeDrawer = () => setDrawerEmail(null);

  // Grouped like the real SoupEntityActionDrawer: each group renders as its own
  // rounded section, with a gap between groups.
  const drawerActionGroups = (): DrawerActionGroup[] => {
    const email = drawerEmail();
    const removeEmail = () => {
      if (email) markDone(email.id);
    };
    return [
      {
        items: [
          { label: t('mobileOnboarding.markDone'), onClick: removeEmail },
        ],
      },
      {
        items: [
          { label: t('mobileOnboarding.moveToFolder'), onClick: () => {} },
          { label: t('mobileOnboarding.copyLink'), onClick: () => {} },
        ],
      },
      {
        label: t('mobileOnboarding.sender'),
        items: [
          { label: t('mobileOnboarding.signal'), onClick: () => {} },
          { label: t('mobileOnboarding.blockSender'), onClick: () => {} },
        ],
      },
      {
        items: [
          {
            label: t('common.delete'),
            destructive: true,
            onClick: removeEmail,
          },
        ],
      },
    ];
  };

  return (
    <div class="flex flex-col gap-4 py-2">
      <header class="flex flex-col gap-2">
        <h1 class="font-[Roboto_Slab_Variable] text-2xl font-[315] tracking-tight text-ink">
          {t('mobileOnboarding.inboxTitle')}
        </h1>
        <p class="font-[Inter_Variable] text-sm font-normal leading-6 text-ink-muted">
          {t('mobileOnboarding.inboxBody')}
        </p>
      </header>

      <ListEntityNoopMetadataProvider>
        <ListLayoutProvider ref={listRef}>
          <SwipableRowProvider
            container={listRef}
            canSwipeLeft={() => true}
            onSwipeLeft={(entityId) => markDone(entityId)}
          >
            <div
              ref={setListRef}
              class="overflow-hidden rounded-2xl border border-edge bg-surface-1/60"
            >
              <For
                each={emails()}
                fallback={
                  <div class="flex flex-col items-center justify-center gap-1.5 px-4 py-10 text-center">
                    <p class="font-[Inter_Variable] text-sm font-medium text-ink">
                      {t('mobileOnboarding.inboxZero')}
                    </p>
                    <p class="font-[Inter_Variable] text-xs font-normal text-ink-muted">
                      {t('mobileOnboarding.inboxZeroBody')}
                    </p>
                  </div>
                }
              >
                {(email) => (
                  <div
                    ref={(el) =>
                      touchHandler(el, () => ({
                        onLongPress: () => setDrawerEmail(email),
                      }))
                    }
                  >
                    <ListEntity
                      entity={email}
                      timestamp={email.updatedAt}
                      hideCheckbox
                      entityRowConfig={{
                        swipeLeftColor: 'bg-success',
                        swipeLeftRevealedComponent: (
                          <CheckIcon class="size-8 text-panel" />
                        ),
                      }}
                    />
                  </div>
                )}
              </For>
            </div>
          </SwipableRowProvider>
        </ListLayoutProvider>
      </ListEntityNoopMetadataProvider>

      <SkillsShortcutCallout compact class="mt-1" />

      {/* Long-press action drawer (markup modeled on SoupEntityActionDrawer). */}
      <MobileDrawer
        side="bottom"
        open={!!drawerEmail()}
        // The long-press opens the drawer while the finger is still down; with
        // Corvu's default "pointerup" strategy the release lands outside the
        // drawer and immediately dismisses it. Close only on a *new* outside
        // pointer-down instead (same as the real SoupEntityActionDrawer).
        closeOnOutsidePointerStrategy="pointerdown"
        onOpenChange={(open) => {
          if (!open) closeDrawer();
        }}
      >
        <MobileDrawer.Portal>
          <MobileDrawer.Overlay />
          <MobileDrawer.Content aria-label={t('mobileOnboarding.actions')}>
            <MobileDrawer.Handle />

            <Show when={drawerEmail()}>
              {(email) => (
                <div class="px-4 pb-4 shrink-0 text-sm font-medium text-ink-muted">
                  <InlineEntity entity={email()} />
                </div>
              )}
            </Show>

            <MobileDrawer.ScrollBody>
              <For each={drawerActionGroups()}>
                {(group, groupIndex) => (
                  <>
                    <Show when={groupIndex() > 0}>
                      <div class="mt-3" />
                    </Show>
                    <Show when={group.label}>
                      <MobileDrawer.Label>{group.label}</MobileDrawer.Label>
                    </Show>
                    <MobileDrawer.Section class="flex flex-col shrink-0">
                      <For each={group.items}>
                        {(action) => (
                          <button
                            type="button"
                            class={cn(
                              'flex items-center gap-3 bg-surface px-4 py-3 text-left text-sm hover:bg-hover hover-transition-bg focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink not-last:mb-px',
                              action.destructive
                                ? 'text-failure-ink'
                                : 'text-ink'
                            )}
                            onClick={() => {
                              action.onClick();
                              closeDrawer();
                            }}
                          >
                            {action.label}
                          </button>
                        )}
                      </For>
                    </MobileDrawer.Section>
                  </>
                )}
              </For>
            </MobileDrawer.ScrollBody>
          </MobileDrawer.Content>
        </MobileDrawer.Portal>
      </MobileDrawer>
    </div>
  );
}
