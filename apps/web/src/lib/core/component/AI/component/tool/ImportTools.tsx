import { t } from '@app/lib/i18n';
import TrayArrowDown from '@icon/system/regular/tray-arrow-down.svg';
import { queryReadyGate } from '@queries/gate';
import { useWorkspaceImportReportQuery } from '@queries/import';
import { createSignal, Show } from 'solid-js';
import { match } from 'ts-pattern';
import { BaseTool } from './BaseTool';
import { Tool } from './Tool';
import {
  createToolRenderer,
  type RenderContext,
  type ToolRenderContext,
  useToolError,
} from './ToolRenderer';

/*
 * Renderers for the import-ledger tools the chat agent can call
 * (CreateImportEntity / ImportNotionPage / ImportFromNotion /
 * DeleteImportEntity / ListImportEntities).
 */

/** Human label for the item a call is about, from its source metadata. */
function itemLabel(metadata: { [k: string]: unknown }): string | undefined {
  for (const key of ['title', 'name', 'identifier']) {
    const value = metadata[key];
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return undefined;
}

export const createImportEntityHandler = createToolRenderer({
  name: 'CreateImportEntity',
  render: (ctx) => (
    <BaseTool
      icon={TrayArrowDown}
      renderContext={ctx.renderContext}
      type="call"
    >
      <div class="min-w-0 flex-1 truncate">
        {ctx.tool.data.status === 'imported'
          ? t('chatTools.recordImport')
          : t('chatTools.stageImport')}{' '}
        <span class="text-ink">
          {itemLabel(ctx.tool.data.metadata) ?? ctx.tool.data.foreignId}
        </span>
      </div>
    </BaseTool>
  ),
});

export const importNotionPageHandler = createToolRenderer({
  name: 'ImportNotionPage',
  render: (ctx) => {
    const [isExpanded, setIsExpanded] = createSignal(false);
    const hasResponse = () => ctx.response !== undefined;
    const status = () =>
      match(ctx.response?.data.outcome)
        .with('imported', () => t('chatTools.imported'))
        .with('already_imported', 'already_imported_by_teammate', () =>
          t('chatTools.alreadyImported')
        )
        .with('previously_declined', () => t('chatTools.previouslyDeclined'))
        .with('import_in_progress', () => t('chatTools.importing'))
        .otherwise(() => undefined);

    return (
      <BaseTool
        icon={TrayArrowDown}
        renderContext={ctx.renderContext}
        type="call"
        response={
          hasResponse() && isExpanded() ? (
            <div class="rounded-md bg-panel px-3 py-2 text-xs text-ink-muted">
              {ctx.response?.data.message}
            </div>
          ) : undefined
        }
      >
        <div class="flex min-w-0 flex-1 items-center justify-between gap-3 overflow-hidden">
          <div class="min-w-0 flex-1 truncate">
            {t('chatTools.importNotionPage')}{' '}
            <span class="text-ink">{ctx.tool.data.pageUrl}</span>
          </div>
          <Tool.ResultToggle
            expanded={isExpanded()}
            onToggle={() => setIsExpanded((expanded) => !expanded)}
            showToggle={hasResponse()}
            status={status()}
          />
        </div>
      </BaseTool>
    );
  },
});

type ImportSource =
  | 'notion'
  | 'linear'
  | 'jira'
  | 'hubspot'
  | 'attio'
  | 'asana'
  | 'clickup'
  | 'google_drive';

function scannedLabel(
  source: ImportSource,
  scanned: { pages: number; dataSources: number }
): string {
  const count = scanned.pages;
  const found = match(source)
    .with('notion', () => t('chatTools.pages', { count }))
    .with('linear', 'jira', 'clickup', () => t('chatTools.issues', { count }))
    .with('asana', () => t('chatTools.tasks', { count }))
    .with('hubspot', 'attio', () => t('chatTools.records', { count }))
    .with('google_drive', () => t('chatTools.items', { count }))
    .exhaustive();
  const groups = match(source)
    .with('notion', () =>
      t('chatTools.databases', { count: scanned.dataSources })
    )
    .with('linear', 'jira', 'clickup', 'asana', () =>
      t('chatTools.projects', { count: scanned.dataSources })
    )
    .with('hubspot', 'attio', 'google_drive', () => undefined)
    .exhaustive();
  return groups ? `${found}, ${groups}` : found;
}

/** Progress while the short plan call waits; the persisted review takes over. */
function WorkspaceScanProgress(props: { source: ImportSource }) {
  const report = useWorkspaceImportReportQuery(() => props.source);
  return (
    <Show when={queryReadyGate(report) ? report.data.scanned : undefined}>
      {(scanned) => (
        <span class="shrink-0 text-ink-muted">
          {t('chatTools.scanFound', {
            what: scannedLabel(props.source, scanned()),
          })}
        </span>
      )}
    </Show>
  );
}

function WorkspaceImportTool(
  ctx: ToolRenderContext<
    | 'ImportFromNotion'
    | 'ImportFromLinear'
    | 'ImportFromJira'
    | 'ImportFromAsana'
    | 'ImportFromHubspot'
    | 'ImportFromAttio'
    | 'ImportFromClickup'
    | 'ImportFromGoogleDrive'
  > &
    RenderContext & {
      source: ImportSource;
    }
) {
  const [isExpanded, setIsExpanded] = createSignal(false);
  const hasResponse = () => ctx.response !== undefined;
  const error = () => useToolError();
  const source = () =>
    match(ctx.source)
      .with('notion', () => 'Notion')
      .with('linear', () => 'Linear')
      .with('jira', () => 'Jira')
      .with('asana', () => 'Asana')
      .with('hubspot', () => 'HubSpot')
      .with('attio', () => 'Attio')
      .with('clickup', () => 'ClickUp')
      .with('google_drive', () => 'Google Drive')
      .exhaustive();
  const label = () =>
    match(ctx.tool.data.action)
      .with('plan', () => t('chatTools.planImport', { source: source() }))
      .with('status', () => t('chatTools.checkImport', { source: source() }))
      .with('cancel', () => t('chatTools.stopImport', { source: source() }))
      .exhaustive();
  return (
    <BaseTool
      icon={TrayArrowDown}
      renderContext={ctx.renderContext}
      type="call"
      response={
        hasResponse() && isExpanded() ? (
          <div class="rounded-md bg-panel px-3 py-2 text-xs text-ink-muted">
            {ctx.response?.data.message}
          </div>
        ) : undefined
      }
    >
      <div class="flex min-w-0 flex-1 items-center justify-between gap-3 overflow-hidden">
        <div class="min-w-0 flex-1 truncate">{label()}</div>
        <Show
          when={ctx.tool.data.action === 'plan' && !hasResponse() && !error()}
        >
          <WorkspaceScanProgress source={ctx.source} />
        </Show>
        <Tool.ResultToggle
          expanded={isExpanded()}
          onToggle={() => setIsExpanded((expanded) => !expanded)}
          showToggle={hasResponse()}
        />
      </div>
    </BaseTool>
  );
}

export const importFromNotionHandler = createToolRenderer({
  name: 'ImportFromNotion',
  render: (ctx) => <WorkspaceImportTool {...ctx} source="notion" />,
});
export const importFromLinearHandler = createToolRenderer({
  name: 'ImportFromLinear',
  render: (ctx) => <WorkspaceImportTool {...ctx} source="linear" />,
});
export const importFromJiraHandler = createToolRenderer({
  name: 'ImportFromJira',
  render: (ctx) => <WorkspaceImportTool {...ctx} source="jira" />,
});
export const importFromAsanaHandler = createToolRenderer({
  name: 'ImportFromAsana',
  render: (ctx) => <WorkspaceImportTool {...ctx} source="asana" />,
});
export const importFromClickupHandler = createToolRenderer({
  name: 'ImportFromClickup',
  render: (ctx) => <WorkspaceImportTool {...ctx} source="clickup" />,
});
export const importFromHubspotHandler = createToolRenderer({
  name: 'ImportFromHubspot',
  render: (ctx) => <WorkspaceImportTool {...ctx} source="hubspot" />,
});
export const importFromAttioHandler = createToolRenderer({
  name: 'ImportFromAttio',
  render: (ctx) => <WorkspaceImportTool {...ctx} source="attio" />,
});

export const importFromGoogleDriveHandler = createToolRenderer({
  name: 'ImportFromGoogleDrive',
  render: (ctx) => <WorkspaceImportTool {...ctx} source="google_drive" />,
});

export const deleteImportEntityHandler = createToolRenderer({
  name: 'DeleteImportEntity',
  render: (ctx) => (
    <BaseTool
      icon={TrayArrowDown}
      renderContext={ctx.renderContext}
      type="call"
    >
      {t('chatTools.declineImport')}
    </BaseTool>
  ),
});

export const listImportEntitiesHandler = createToolRenderer({
  name: 'ListImportEntities',
  render: (ctx) => (
    <BaseTool
      icon={TrayArrowDown}
      renderContext={ctx.renderContext}
      type="call"
    >
      {t('chatTools.listImports')}
    </BaseTool>
  ),
});
