import { t } from '@app/lib/i18n';
import { deepEqual } from '@core/util/compareUtils';
import { fireAndForget } from '@core/util/fireAndForget';
import CheckIcon from '@icon/system/regular/check.svg';
import CopyIcon from '@icon/system/regular/copy.svg';
import { createSolidMachine } from '@rox-one/machine/solid';
import { Button, CopyButton, OptionSelect, ToggleSwitch } from '@ui';
import { For, type JSX, onCleanup, Show } from 'solid-js';
import {
  type ProfileSave,
  type ProfileSaveEvent,
  profileSave,
  SAVED_NOTE_MS,
} from '../core/profile-save';
import { SettingsCard, SettingsRow, SettingsSection } from '../primitives';
import { createEntrance } from '../primitives/entrance';
import {
  type ScopedQueryResult,
  useAccountScope,
  useScopedDraft,
  useScopedQuery,
} from './AccountScopeContext';
import { copyText } from './copy-text';
import { PublishedPagesSettings } from './PublishedPagesSettings';
import { publicProfileUrl, shortProfileUrl } from './public-profile';
import type { DmPolicy, ProfilePrivacySnapshot } from './types';
import { isSafeProfileUrl } from './types';

type ProfileDraft = Pick<
  ProfilePrivacySnapshot,
  | 'displayName'
  | 'bio'
  | 'links'
  | 'visibility'
  | 'showRoxEmail'
  | 'allowIndexing'
  | 'dmPolicy'
>;

const editableFields = (snapshot: ProfilePrivacySnapshot): ProfileDraft => ({
  displayName: snapshot.displayName,
  bio: snapshot.bio,
  links: snapshot.links,
  visibility: snapshot.visibility,
  showRoxEmail: snapshot.showRoxEmail,
  allowIndexing: snapshot.allowIndexing,
  dmPolicy: snapshot.dmPolicy,
});

export function useProfilePrivacyQuery(): ScopedQueryResult<ProfilePrivacySnapshot> {
  const scope = useAccountScope();
  return useScopedQuery<ProfilePrivacySnapshot>(
    () => 'profile-privacy',
    (ctx) => scope.client().fetchProfilePrivacy(ctx)
  );
}

function LinksEditor(props: {
  links: string[];
  onChange: (links: string[]) => void;
}) {
  const [typed, setTyped] = useScopedDraft(() => '');
  const [invalid, setInvalid] = useScopedDraft(() => false);

  const add = () => {
    const link = typed().trim();
    if (!link) return;
    if (!isSafeProfileUrl(link)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (!props.links.includes(link)) props.onChange([...props.links, link]);
    setTyped('');
  };

  return (
    <div class="flex w-72 max-w-full flex-col gap-2">
      <div class="flex items-center gap-2">
        <input
          type="url"
          aria-label={t('roxAccount.profileLinksLabel')}
          placeholder="https://example.com"
          class="settings-input min-w-0 flex-1"
          value={typed()}
          onInput={(event) => {
            setTyped(event.currentTarget.value);
            setInvalid(false);
          }}
        />
        <Button variant="secondary" size="sm" onClick={add}>
          {t('roxAccount.profileAddLink')}
        </Button>
      </div>
      <Show when={invalid()}>
        <span role="alert" class="text-xs text-failure">
          {t('roxAccount.profileLinkInvalid')}
        </span>
      </Show>
      <For each={props.links}>
        {(link) => (
          <div class="flex items-center justify-between gap-2 text-sm">
            <span class="ph-no-capture truncate text-ink">{link}</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                props.onChange(props.links.filter((item) => item !== link))
              }
            >
              {t('roxAccount.remove')}
            </Button>
          </div>
        )}
      </For>
    </div>
  );
}

function ShareLinkRow(props: { label: string; url: string }) {
  return (
    <SettingsRow stackOnNarrow label={props.label} description={props.url}>
      <CopyButton
        variant="secondary"
        size="sm"
        icon={<CopyIcon class="size-4" />}
        copiedTooltip={t('roxAccount.copied')}
        onClick={() => copyText(props.url)}
      >
        {t('roxAccount.copy')}
      </CopyButton>
    </SettingsRow>
  );
}

/** Stays at the bottom of the screen while the profile has unsaved changes. */
function SaveBar(props: {
  dirty: boolean;
  state: ProfileSave['t'];
  onCancel: () => void;
  onSave: () => void;
}) {
  const note = (): JSX.Element => {
    if (props.state === 'failed') {
      return (
        <span role="alert" class="text-failure">
          {t('roxAccount.draftSaveFailed')}
        </span>
      );
    }
    if (!props.dirty) {
      return (
        <span role="status" class="inline-flex items-center gap-2 text-ink">
          <CheckIcon class="size-4 text-success" />
          {t('roxAccount.profileSaved')}
        </span>
      );
    }
    return <span class="text-ink">{t('roxAccount.draftUnsaved')}</span>;
  };

  let root!: HTMLDivElement;
  createEntrance(() => root);
  return (
    <div ref={root} class="sticky bottom-4 z-10">
      <div
        data-enter
        class="elevated-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm"
      >
        {note()}
        <Show when={props.dirty}>
          <div class="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={props.state === 'saving'}
              onClick={() => props.onCancel()}
            >
              {t('roxAccount.draftCancel')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={props.state === 'saving'}
              onClick={() => props.onSave()}
            >
              {t('roxAccount.save')}
            </Button>
          </div>
        </Show>
      </div>
    </div>
  );
}

/** Everything other people see of the account, and who may find and write it. */
export function ProfilePrivacySections(props: {
  query: ScopedQueryResult<ProfilePrivacySnapshot>;
  data: ProfilePrivacySnapshot;
}) {
  const scope = useAccountScope();
  const [draft, setDraft] = useScopedDraft<ProfileDraft | undefined>(
    () => undefined
  );
  const saving = createSolidMachine<ProfileSave, ProfileSaveEvent>({
    initial: { t: 'idle' },
    def: profileSave,
    scopes: {
      saved: (_state, dispatch) => {
        const timer = setTimeout(
          () => dispatch({ t: 'note-ended' }),
          SAVED_NOTE_MS
        );
        return () => clearTimeout(timer);
      },
    },
  });
  onCleanup(scope.registerScopeReset(() => saving.dispatch({ t: 'reset' })));

  const values = () => draft() ?? editableFields(props.data);
  const dirty = () => {
    const edited = draft();
    return (
      edited !== undefined && !deepEqual(edited, editableFields(props.data))
    );
  };
  const edit = (change: Partial<ProfileDraft>) => {
    setDraft({ ...values(), ...change });
    saving.dispatch({ t: 'edited' });
  };
  const cancel = () => {
    setDraft(undefined);
    saving.dispatch({ t: 'reset' });
  };

  const save = async () => {
    if (saving.matches('saving')) return;
    const sent = values();
    saving.dispatch({ t: 'started' });
    const req = scope.beginScopedRequest();
    const isCurrent = () =>
      !req.context.signal.aborted && scope.scopeEpoch() === req.epoch;
    try {
      const updated = await scope.client().updateProfilePrivacy(req.context, {
        ...sent,
        displayName: sent.displayName.trim(),
      });
      if (!isCurrent()) return;
      props.query.mutateLocal(updated);
      // Anything typed while this was being saved stays as a new draft.
      if (deepEqual(draft(), sent)) setDraft(undefined);
      saving.dispatch({ t: 'succeeded' });
    } catch {
      if (isCurrent()) saving.dispatch({ t: 'failed' });
    } finally {
      req.finish();
    }
  };

  return (
    <div class="flex flex-col gap-8">
      <SettingsSection
        title={t('roxAccount.profileIdentitySection')}
        target="Public profile"
        description={t('roxAccount.profileIdentityDescription')}
      >
        <SettingsCard>
          <SettingsRow
            stackOnNarrow
            label={t('roxAccount.profileDisplayNameLabel')}
          >
            <input
              type="text"
              aria-label={t('roxAccount.profileDisplayNameLabel')}
              class="ph-no-capture settings-input w-72 max-w-full"
              value={values().displayName}
              onInput={(event) =>
                edit({ displayName: event.currentTarget.value })
              }
            />
          </SettingsRow>
          <SettingsRow
            stackOnNarrow
            align="start"
            label={t('roxAccount.profileBioLabel')}
          >
            <textarea
              aria-label={t('roxAccount.profileBioLabel')}
              placeholder={t('roxAccount.profileBioPlaceholder')}
              rows={3}
              class="ph-no-capture settings-input min-h-20 w-72 max-w-full resize-y py-2"
              value={values().bio}
              onInput={(event) => edit({ bio: event.currentTarget.value })}
            />
          </SettingsRow>
          <SettingsRow
            stackOnNarrow
            align="start"
            label={t('roxAccount.profileLinksLabel')}
            description={t('roxAccount.profileLinksHint')}
          >
            <LinksEditor
              links={values().links}
              onChange={(links) => edit({ links })}
            />
          </SettingsRow>
        </SettingsCard>
      </SettingsSection>

      <SettingsSection
        title={t('roxAccount.profilePrivacySection')}
        target="Visibility and indexing"
      >
        <SettingsCard>
          <SettingsRow
            stackOnNarrow
            label={t('roxAccount.profileVisibilityLabel')}
            description={t('roxAccount.profileVisibilityDesc')}
          >
            <ToggleSwitch
              size="md"
              label={t('roxAccount.profileVisibilityLabel')}
              labelClass="sr-only"
              checked={values().visibility === 'public'}
              onChange={(isPublic) =>
                edit({ visibility: isPublic ? 'public' : 'private' })
              }
            />
          </SettingsRow>
          <Show when={values().visibility === 'private'}>
            <div
              role="note"
              class="bg-alert-bg px-4 py-2.5 text-sm text-alert-ink"
            >
              {t('roxAccount.profileHideWarning')}
            </div>
          </Show>
          <SettingsRow
            stackOnNarrow
            label={t('roxAccount.profileShowRoxEmailLabel')}
            description={t('roxAccount.profileShowRoxEmailNotice')}
          >
            <ToggleSwitch
              size="md"
              label={t('roxAccount.profileShowRoxEmailLabel')}
              labelClass="sr-only"
              checked={values().showRoxEmail}
              onChange={(showRoxEmail) => edit({ showRoxEmail })}
            />
          </SettingsRow>
          <SettingsRow
            stackOnNarrow
            label={t('roxAccount.profileAllowIndexingLabel')}
            description={t('roxAccount.profileAllowIndexingDesc')}
          >
            <ToggleSwitch
              size="md"
              label={t('roxAccount.profileAllowIndexingLabel')}
              labelClass="sr-only"
              checked={values().allowIndexing}
              onChange={(allowIndexing) => edit({ allowIndexing })}
            />
          </SettingsRow>
          <SettingsRow
            stackOnNarrow
            label={t('roxAccount.profileDmPolicyLabel')}
            description={t('roxAccount.profileDmSection')}
          >
            <OptionSelect<DmPolicy>
              label={t('roxAccount.profileDmPolicyLabel')}
              class="w-56 max-w-full"
              options={[
                { value: 'everyone', label: t('roxAccount.profileDmEveryone') },
                { value: 'requests', label: t('roxAccount.profileDmRequests') },
                { value: 'friends', label: t('roxAccount.profileDmFriends') },
                { value: 'nobody', label: t('roxAccount.profileDmNobody') },
              ]}
              value={values().dmPolicy}
              onChange={(dmPolicy) => edit({ dmPolicy })}
            />
          </SettingsRow>
        </SettingsCard>
      </SettingsSection>

      <Show when={dirty() || saving.matches('saved')}>
        <SaveBar
          dirty={dirty()}
          state={saving.state().t}
          onCancel={cancel}
          onSave={() => fireAndForget(save(), 'rox-profile-save')}
        />
      </Show>

      <SettingsSection
        title={t('roxAccount.profileChannelsSection')}
        target="Published channels"
      >
        <SettingsCard>
          <For
            each={props.data.publishedChannels}
            fallback={
              <SettingsRow
                label={t('roxAccount.profileNoPublishedChannels')}
                muted
              />
            }
          >
            {(channel) => (
              <SettingsRow
                label={channel.name}
                description={`/${channel.slug}`}
              >
                <span class="rounded-full bg-active px-2.5 py-0.5 text-xs text-ink-muted">
                  {channel.published
                    ? t('roxAccount.overviewProfilePublic')
                    : t('roxAccount.overviewProfilePrivate')}
                </span>
              </SettingsRow>
            )}
          </For>
        </SettingsCard>
      </SettingsSection>

      <PublishedPagesSettings handle={props.data.handle} />

      <SettingsSection
        title={t('roxAccount.profileShareSection')}
        target="Profile links"
      >
        <SettingsCard>
          <ShareLinkRow
            label={t('roxAccount.profileShortLinkLabel')}
            url={shortProfileUrl(props.data.handle)}
          />
          <ShareLinkRow
            label={t('roxAccount.profileFullLinkLabel')}
            url={publicProfileUrl(props.data.handle)}
          />
        </SettingsCard>
      </SettingsSection>
    </div>
  );
}
