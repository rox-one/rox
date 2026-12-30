import type { EffectiveSet } from '@app/lib/extension-host/core/types';
import { type TranslationKey, t } from '@app/lib/i18n';
import guideMessages from '@app/lib/i18n/locales/en/extension-guide';
import { fireAndForget } from '@core/util/fireAndForget';
import {
  safeModeOf,
  useExtensionEffectiveSetQuery,
} from '@queries/extensions/effective-set';
import type { ContributionKind } from '@rox-one/extension-sdk';
import surfacesCatalog from '@rox-one/extension-sdk/surfaces.json';
import { Badge, Button, Tabs } from '@ui';
import { createSignal, For, Match, Show, Switch } from 'solid-js';

function isGuideMessage(key: string): key is keyof typeof guideMessages {
  return Object.hasOwn(guideMessages, key);
}

// SDK prose can change independently. Show the current contract verbatim
// until its translation has caught up, and never modify the agent report.
function guideText(key: string, source: string) {
  const id = key.replace(/[.-]/g, '_');
  if (!isGuideMessage(id) || guideMessages[id] !== source) return source;
  return t(`extensionGuide.${id}`);
}

function runsOn(value: string) {
  if (value === 'web') return t('extensionGuide.runWeb');
  if (value === 'server') return t('extensionGuide.runServer');
  if (value === 'web | server') return t('extensionGuide.runEither');
  if (value === 'executor') return t('extensionGuide.executor');
  return value;
}

function capabilityStatus(status: string) {
  if (status === 'reserved') return t('extensionGuide.reserved');
  if (status === 'enforced') return t('extensionGuide.enforced');
  if (status === 'executor') return t('extensionGuide.executor');
  return status;
}

export type GuideSectionTab =
  | 'contributions'
  | 'slots'
  | 'capabilities'
  | 'transforms'
  | 'events'
  | 'safe-mode'
  | 'holders';

export type ContributionSchemaSpec = {
  readonly label: TranslationKey;
  readonly schema: string;
};

/** Exhaustive schema summary keyed by `ContributionKind`. */
export const CONTRIBUTION_KIND_SCHEMAS: Record<
  ContributionKind,
  ContributionSchemaSpec
> = {
  panel: {
    label: 'extensionGuide.label_panel',
    schema:
      '{ kind: "panel", id, titleKey, placement: "rail" | "split" | "side-panel", objectTypes?, icon?, handler? | view? }',
  },
  objectAction: {
    label: 'extensionGuide.label_objectAction',
    schema:
      '{ kind: "objectAction", id, titleKey, objectTypes: ObjectType[], selection: "single" | "multiple", destructive?, icon?, handler }',
  },
  command: {
    label: 'extensionGuide.label_command',
    schema:
      '{ kind: "command", id, titleKey, keywordKeys?: MessageKey[], handler }',
  },
  settingsPage: {
    label: 'extensionGuide.label_settingsPage',
    schema: '{ kind: "settingsPage", id, titleKey, handler }',
  },
  chatCard: {
    label: 'extensionGuide.label_chatCard',
    schema:
      '{ kind: "chatCard", id, tool, render: "view" | "component", handler?, answerSchema? }',
  },
  eventHandler: {
    label: 'extensionGuide.label_eventHandler',
    schema:
      '{ kind: "eventHandler", id, events: EventName[], runsOn: "web" | "server", handler }',
  },
  agentTool: {
    label: 'extensionGuide.label_agentTool',
    schema:
      '{ kind: "agentTool", id, titleKey, description, hint: "readonly" | "write" | "destructive", inputSchema, outputSchema?, requires: Capability[], alwaysListed?, limits?, handler }',
  },
  backgroundTask: {
    label: 'extensionGuide.label_backgroundTask',
    schema:
      '{ kind: "backgroundTask", id, everySeconds: 60..86400, requires: Capability[], handler }',
  },
  executorAdapter: {
    label: 'extensionGuide.label_executorAdapter',
    schema: '{ kind: "executorAdapter", id, titleKey, scheme, handler }',
  },
  beforeToolCallAdvisor: {
    label: 'extensionGuide.label_beforeToolCallAdvisor',
    schema:
      '{ kind: "beforeToolCallAdvisor", id, titleKey, toolFilters?: string[], timeoutMs?: 1..500, handler }',
  },
  styleSlot: {
    label: 'extensionGuide.label_styleSlot',
    schema:
      '{ kind: "styleSlot", id, titleKey, slot: StyleSlotTarget, allowedTokens: CssTokenName[], tokens? | handler? }',
  },
  sidebarGroup: {
    label: 'extensionGuide.label_sidebarGroup',
    schema:
      '{ kind: "sidebarGroup", id, titleKey, target: "conversations" | "agents" | "tasks", supportsBulkActions?, handler }',
  },
  slot: {
    label: 'extensionGuide.label_slot',
    schema:
      '{ kind: "slot", id, titleKey, slot: SlotId, mode: "additive" | "exclusive", objectTypes?, qualifiers?, handler? | view? }',
  },
  contentTransform: {
    label: 'extensionGuide.label_contentTransform',
    schema:
      '{ kind: "contentTransform", id, titleKey, target: TransformTarget, ops: TransformOp[] }',
  },
  composerSource: {
    label: 'extensionGuide.label_composerSource',
    schema:
      '{ kind: "composerSource", id, titleKey, role: "mention" | "slash" | "plus" | "banner", handler }',
  },
  documentProvider: {
    label: 'extensionGuide.label_documentProvider',
    schema:
      '{ kind: "documentProvider", id, titleKey, formats: { fileType, version }[], capabilities: ("preview" | "edit" | "create" | "import" | "export" | "templates" | "agentTools")[], agentTools?: LocalId[], handler }',
  },
  agentSkill: {
    label: 'extensionGuide.label_agentSkill',
    schema:
      '{ kind: "agentSkill", id, titleKey, name, description, markdown, when?: AgentWhen }',
  },
  agentInstructions: {
    label: 'extensionGuide.label_agentInstructions',
    schema:
      '{ kind: "agentInstructions", id, titleKey, text, when?: AgentWhen }',
  },
  mcpServer: {
    label: 'extensionGuide.label_mcpServer',
    schema:
      '{ kind: "mcpServer", id, titleKey, url: "https://...", connection, when?: AgentWhen }',
  },
  theme: {
    label: 'extensionGuide.label_theme',
    schema:
      '{ kind: "theme", id, labelKey, appearance: "light" | "dark", tokens: Record<"--rox-*", string> }',
  },
};

const GUIDE_SECTIONS: readonly {
  value: GuideSectionTab;
  key:
    | 'extensions.guideTabContributions'
    | 'extensions.guideTabSlots'
    | 'extensions.guideTabCapabilities'
    | 'extensions.guideTabTransforms'
    | 'extensions.guideTabEvents'
    | 'extensions.guideTabSafeMode'
    | 'extensions.guideTabLiveHolders';
}[] = [
  { value: 'contributions', key: 'extensions.guideTabContributions' },
  { value: 'slots', key: 'extensions.guideTabSlots' },
  { value: 'capabilities', key: 'extensions.guideTabCapabilities' },
  { value: 'transforms', key: 'extensions.guideTabTransforms' },
  { value: 'events', key: 'extensions.guideTabEvents' },
  { value: 'safe-mode', key: 'extensions.guideTabSafeMode' },
  { value: 'holders', key: 'extensions.guideTabLiveHolders' },
];

/**
 * Produces the same JSON payload shape returned by `ReadExtensionSurfaces` so
 * clipboard handoff and agent tool introspection match.
 */
export function buildSurfacesReportForAgent(
  effectiveSet: EffectiveSet | undefined
) {
  const safeMode = safeModeOf(effectiveSet) !== undefined;
  const slotHolders = safeMode ? {} : (effectiveSet?.slotHolders ?? {});
  const enabledPackages = safeMode
    ? []
    : (effectiveSet?.packages.map((pkg) => pkg.id) ?? []);
  return {
    catalog: surfacesCatalog,
    slotHolders,
    enabledPackages,
    safeMode,
  };
}

export function PluginGuide() {
  const [section, setSection] = createSignal<GuideSectionTab>('contributions');
  const [copyStatus, setCopyStatus] = createSignal<
    'copying' | 'copied' | 'failed'
  >();
  const effectiveQuery = useExtensionEffectiveSetQuery();

  const report = () => buildSurfacesReportForAgent(effectiveQuery.data);
  const holderEntries = () => Object.entries(report().slotHolders);
  const contributionItems = () => surfacesCatalog.contributionKinds;
  const slotItems = () => surfacesCatalog.slots;

  const copyForAgent = async () => {
    if (copyStatus() === 'copying') return;

    const clipboard = navigator.clipboard;
    if (typeof clipboard?.writeText !== 'function') {
      setCopyStatus('failed');
      return;
    }

    setCopyStatus('copying');
    try {
      await clipboard.writeText(JSON.stringify(report(), null, 2));
    } catch {
      setCopyStatus('failed');
      return;
    }
    setCopyStatus('copied');
  };

  return (
    <section
      class="mx-auto flex max-w-5xl flex-col gap-4"
      data-testid="plugin-guide"
    >
      <div class="flex flex-wrap items-start justify-between gap-3 border-b border-edge-muted pb-3">
        <div class="flex flex-col gap-1">
          <h2 class="text-base font-semibold text-ink">
            {t('extensions.guideTitle')}
          </h2>
          <p class="text-sm text-ink-muted">{t('extensions.guideSubtitle')}</p>
        </div>
        <div class="flex flex-col items-start gap-1 sm:items-end sm:text-right">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            data-testid="copy-surfaces-for-agent"
            aria-busy={copyStatus() === 'copying'}
            onClick={() =>
              fireAndForget(copyForAgent(), 'extensions-guide-copy')
            }
          >
            {t('extensions.guideCopyForAgent')}
          </Button>
          <p
            role="status"
            class="text-sm"
            classList={{
              'text-failure': copyStatus() === 'failed',
              'text-ink-muted': copyStatus() !== 'failed',
            }}
          >
            <Switch>
              <Match when={copyStatus() === 'copied'}>
                {t('extensions.guideCopiedForAgent')}
              </Match>
              <Match when={copyStatus() === 'failed'}>
                {t('extensions.guideCopyFailed')}
              </Match>
            </Switch>
          </p>
        </div>
      </div>

      <Tabs
        aria-label={t('extensions.guideTabsLabel')}
        size="sm"
        wrap
        options={GUIDE_SECTIONS.map((entry) => ({
          value: entry.value,
          label: t(entry.key),
        }))}
        value={section()}
        onChange={(next) => setSection(next)}
      />

      <Switch>
        <Match when={section() === 'contributions'}>
          <div class="flex flex-col gap-3" data-guide-panel="contributions">
            <For each={contributionItems()}>
              {(item) => {
                const spec = () =>
                  CONTRIBUTION_KIND_SCHEMAS[
                    item.kind as ContributionKind | 'theme'
                  ];
                return (
                  <article
                    class="flex flex-col gap-2 rounded-lg border border-card-line bg-card-fill p-3"
                    data-contribution-kind={item.kind}
                  >
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-mono text-sm font-semibold text-ink">
                        {item.kind}
                      </span>
                      <Badge size="xs" variant="secondary">
                        {t(spec().label)}
                      </Badge>
                      <Badge size="xs" variant="secondary">
                        {runsOn(item.runsOn)}
                      </Badge>
                    </div>
                    <p class="text-sm text-ink">
                      {guideText(`summary_${item.kind}`, item.summary)}
                    </p>
                    <code class="block overflow-x-auto rounded bg-ink/5 px-2 py-1 font-mono text-xs text-ink">
                      {spec().schema}
                    </code>
                    <Show when={item.kind === 'documentProvider'}>
                      <p class="text-xs text-ink-muted">
                        {t('extensionGuide.providerRequirements')}
                      </p>
                    </Show>
                    <p class="text-xs text-ink-muted">
                      {guideText(`rule_${item.kind}`, item.fallbackRule)}
                    </p>
                    <pre class="overflow-x-auto rounded bg-ink/5 p-2 font-mono text-xs text-ink">
                      {item.exampleJson}
                    </pre>
                  </article>
                );
              }}
            </For>
          </div>
        </Match>

        <Match when={section() === 'slots'}>
          <div class="flex flex-col gap-3" data-guide-panel="slots">
            <For each={slotItems()}>
              {(slot) => {
                const holder = () => report().slotHolders[slot.id];
                return (
                  <article
                    class="flex flex-col gap-1.5 rounded-lg border border-card-line bg-card-fill p-3"
                    data-slot-id={slot.id}
                  >
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-mono text-sm font-semibold text-ink">
                        {slot.id}
                      </span>
                      <Badge size="xs" variant="secondary">
                        {slot.mode === 'exclusive'
                          ? t('extensionGuide.exclusive')
                          : t('extensionGuide.additive')}
                      </Badge>
                      <Show when={slot.takesQualifiers}>
                        <Badge size="xs" variant="secondary">
                          {t('extensionGuide.qualified')}
                        </Badge>
                      </Show>
                      <Show when={slot.takesObjectTypes}>
                        <Badge size="xs" variant="secondary">
                          {t('extensionGuide.hasObjectTypes')}
                        </Badge>
                      </Show>
                      <Show when={holder()}>
                        {(activeHolder) => (
                          <Badge size="xs" variant="accent">
                            {activeHolder()}
                          </Badge>
                        )}
                      </Show>
                    </div>
                    <p class="text-sm text-ink">
                      {guideText(`slot_${slot.id}`, slot.summary)}
                    </p>
                    <code class="block overflow-x-auto rounded bg-ink/5 px-2 py-1 font-mono text-xs text-ink">
                      {t('extensionGuide.props')}: {slot.propsSummary}
                    </code>
                    <Show when={slot.requiredCapabilities.length > 0}>
                      <p class="font-mono text-xs text-ink-muted">
                        {t('extensionGuide.requires')}:{' '}
                        {slot.requiredCapabilities.join(', ')}
                      </p>
                    </Show>
                    <p class="text-xs text-ink-muted">
                      {guideText(`fallback_${slot.mode}`, slot.fallbackRule)}
                    </p>
                  </article>
                );
              }}
            </For>
          </div>
        </Match>

        <Match when={section() === 'capabilities'}>
          <div class="flex flex-col gap-2" data-guide-panel="capabilities">
            <For each={surfacesCatalog.capabilities}>
              {(cap) => (
                <article
                  class="flex flex-col gap-1 rounded-lg border border-card-line bg-card-fill p-3"
                  data-guide-capability={cap.capability}
                >
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="font-mono text-sm font-semibold text-ink">
                      {cap.capability}
                    </span>
                    <Badge size="xs" variant="secondary">
                      {capabilityStatus(cap.status)}
                    </Badge>
                    <Show when={cap.isExecutor && cap.status !== 'executor'}>
                      <Badge size="xs" variant="secondary">
                        {t('extensionGuide.executor')}
                      </Badge>
                    </Show>
                  </div>
                  <p class="text-sm text-ink">
                    {guideText(`cap_${cap.capability}`, cap.summary)}
                  </p>
                  <Show when={cap.scopeForms.length > 0}>
                    <p class="font-mono text-xs text-ink-muted">
                      {t('extensionGuide.scopes')}: {cap.scopeForms.join(', ')}
                    </p>
                  </Show>
                </article>
              )}
            </For>
          </div>
        </Match>

        <Match when={section() === 'transforms'}>
          <div class="flex flex-col gap-3" data-guide-panel="transforms">
            <div class="rounded-lg border border-card-line bg-card-fill p-3 text-sm">
              <p class="text-ink">
                {guideText('contract', surfacesCatalog.transforms.contractRule)}
              </p>
              <p class="mt-1 font-mono text-xs text-ink-muted">
                {t('extensionGuide.ops', {
                  limit: surfacesCatalog.transforms.maxOpsPerContribution,
                })}
                : {surfacesCatalog.transforms.operations.join(', ')}
              </p>
            </div>
            <For each={surfacesCatalog.transforms.targets}>
              {(target) => (
                <article
                  class="flex flex-col gap-1.5 rounded-lg border border-card-line bg-card-fill p-3"
                  data-transform-target={target.target}
                >
                  <span class="font-mono text-sm font-semibold text-ink">
                    {target.target}
                  </span>
                  <p class="text-sm text-ink">
                    {guideText(`transform_${target.target}`, target.summary)}
                  </p>
                  <p class="font-mono text-xs text-ink-muted">
                    {t('extensionGuide.fields')}: {target.fields.join(', ')}
                  </p>
                  <p class="font-mono text-xs text-ink-muted">
                    {t('extensionGuide.requires')}:{' '}
                    {target.requiredCapabilities.join(', ')}
                  </p>
                </article>
              )}
            </For>
          </div>
        </Match>

        <Match when={section() === 'events'}>
          <div class="flex flex-col gap-3" data-guide-panel="events">
            <For each={surfacesCatalog.hooks.events}>
              {(event) => (
                <article class="flex flex-col gap-1 rounded-lg border border-card-line bg-card-fill p-3">
                  <div class="flex items-center gap-2">
                    <span class="font-mono text-sm font-semibold text-ink">
                      {event.name}
                    </span>
                    <Badge size="xs" variant="secondary">
                      {runsOn(event.runsOn)}
                    </Badge>
                  </div>
                  <code class="font-mono text-xs text-ink-muted">
                    {event.payloadSummary}
                  </code>
                </article>
              )}
            </For>
            <For each={surfacesCatalog.hooks.composerRoles}>
              {(role) => (
                <article class="flex flex-col gap-1 rounded-lg border border-card-line bg-card-fill p-3">
                  <div class="flex items-center gap-2">
                    <span class="font-mono text-sm font-semibold text-ink">
                      composerSource:{role.role}
                    </span>
                    <Badge size="xs" variant="secondary">
                      {t('extensionGuide.rowLimits', {
                        rows: role.maxRows,
                        ms: role.deadlineMs,
                      })}
                    </Badge>
                  </div>
                  <p class="text-sm text-ink">
                    {guideText(`composer_${role.role}`, role.summary)}
                  </p>
                </article>
              )}
            </For>
            <For each={surfacesCatalog.hooks.styleSlots}>
              {(styleSlot) => (
                <article class="flex flex-col gap-1 rounded-lg border border-card-line bg-card-fill p-3">
                  <span class="font-mono text-sm font-semibold text-ink">
                    styleSlot:{styleSlot.slot}
                  </span>
                  <p class="text-sm text-ink">
                    {guideText(`style_${styleSlot.slot}`, styleSlot.summary)}
                  </p>
                  <code class="font-mono text-xs text-ink-muted">
                    {styleSlot.tokenPattern}
                  </code>
                </article>
              )}
            </For>
            <For each={surfacesCatalog.hooks.sidebarTargets}>
              {(sidebar) => (
                <article class="flex flex-col gap-1 rounded-lg border border-card-line bg-card-fill p-3">
                  <span class="font-mono text-sm font-semibold text-ink">
                    sidebarGroup:{sidebar.target}
                  </span>
                  <p class="text-sm text-ink">
                    {guideText(`sidebar_${sidebar.target}`, sidebar.summary)}
                  </p>
                </article>
              )}
            </For>
          </div>
        </Match>

        <Match when={section() === 'safe-mode'}>
          <div class="flex flex-col gap-3" data-guide-panel="safe-mode">
            <article class="flex flex-col gap-2 rounded-lg border border-card-line bg-card-fill p-3 text-sm">
              <p class="text-ink">
                {guideText('safeMode', surfacesCatalog.safeMode.summary)}
              </p>
              <ul class="flex flex-col gap-1 font-mono text-xs text-ink-muted">
                <li>
                  {t('extensionGuide.errorBudget', {
                    limit: surfacesCatalog.safeMode.contributionErrorLimit,
                    ms: surfacesCatalog.safeMode.contributionErrorWindowMs,
                  })}
                </li>
                <li>
                  {t('extensionGuide.tempTtl', {
                    seconds:
                      surfacesCatalog.safeMode.temporaryEnableMaxTtlSeconds,
                  })}
                </li>
                <li>
                  {t('extensionGuide.reasons')}:{' '}
                  {surfacesCatalog.safeMode.reasons.join(', ')}
                </li>
                <li>
                  {t('extensionGuide.tabParam')}:{' '}
                  {surfacesCatalog.safeMode.tabQueryParam}
                </li>
              </ul>
            </article>
          </div>
        </Match>

        <Match when={section() === 'holders'}>
          <div class="flex flex-col gap-3" data-guide-panel="holders">
            <div class="rounded-lg border border-card-line bg-card-fill p-3 text-sm">
              <p class="font-medium text-ink">
                {report().safeMode
                  ? t('extensions.guideSafeModeActive')
                  : t('extensions.guideSafeModeInactive')}
              </p>
            </div>
            <Show
              when={holderEntries().length > 0}
              fallback={
                <p class="text-sm text-ink-muted">
                  {t('extensions.guideNoHolders')}
                </p>
              }
            >
              <div class="flex flex-col gap-2">
                <For each={holderEntries()}>
                  {([slotKey, holderKey]) => (
                    <div
                      class="flex items-center justify-between rounded-lg border border-edge-muted px-3 py-2 font-mono text-xs"
                      data-live-slot-holder={slotKey}
                    >
                      <span class="font-semibold text-ink">{slotKey}</span>
                      <span class="text-ink-muted">{holderKey}</span>
                    </div>
                  )}
                </For>
              </div>
            </Show>
            <Show
              when={report().enabledPackages.length > 0}
              fallback={
                <p class="text-sm text-ink-muted">
                  {t('extensions.guideNoEnabledPackages')}
                </p>
              }
            >
              <div class="flex flex-wrap gap-1.5">
                <For each={report().enabledPackages}>
                  {(pkgId) => (
                    <Badge size="xs" variant="secondary">
                      {pkgId}
                    </Badge>
                  )}
                </For>
              </div>
            </Show>
          </div>
        </Match>
      </Switch>
    </section>
  );
}
