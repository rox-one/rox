import { t } from '@app/lib/i18n';
import { BaseTool } from '@core/component/AI/component/tool/BaseTool';
import { createToolRenderer } from '@core/component/AI/component/tool/ToolRenderer';
import FileCsv from '@icon/system/regular/file-csv.svg';
import Kanban from '@icon/system/regular/kanban.svg';
import { queryClient } from '@queries/client';
import { soupKeys } from '@queries/soup/keys';
import { Show } from 'solid-js';
import {
  PipelineEntriesToolResponse,
  PipelinesToolResponse,
  recordName,
  UpdatedEntriesToolResponse,
} from './components/tool-pipelines';
import { crmKeys } from './queries/keys';

/** New, renamed, re-shared or reshaped pipelines show in the sidebar now. */
async function refreshPipelines() {
  await queryClient.invalidateQueries({ queryKey: crmKeys.pipelines._def });
}

/** Imported companies and entries show in listings and open pipelines now. */
async function refreshImported() {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: crmKeys._def }),
    queryClient.invalidateQueries({ queryKey: soupKeys._def }),
  ]);
}

function Summary(props: { text: string }) {
  return <p class="px-2 py-1 text-xs text-ink-muted">{props.text}</p>;
}

function Status(props: { text?: string }) {
  return (
    <Show when={props.text}>
      {(text) => (
        <span class="shrink-0 whitespace-nowrap text-xs text-ink-extra-muted">
          {text()}
        </span>
      )}
    </Show>
  );
}

function Label(props: { children: string; status?: string }) {
  return (
    <div class="flex min-w-0 flex-1 items-center justify-between gap-3 overflow-hidden">
      <span class="min-w-0 truncate">{props.children}</span>
      <Status text={props.status} />
    </div>
  );
}

const listPipelinesHandler = createToolRenderer({
  name: 'ListPipelines',
  render: (ctx) => (
    <BaseTool
      icon={Kanban}
      renderContext={ctx.renderContext}
      type="call"
      response={
        ctx.response ? (
          <PipelinesToolResponse pipelines={ctx.response.data.pipelines} />
        ) : undefined
      }
    >
      <Label
        status={
          ctx.response
            ? t('crmTools.pipelines', {
                count: ctx.response.data.pipelines.length,
              })
            : undefined
        }
      >
        {t('crmTools.listPipelines')}
      </Label>
    </BaseTool>
  ),
});

const findPipelineEntriesHandler = createToolRenderer({
  name: 'FindPipelineEntries',
  render: (ctx) => {
    const groups = () => ctx.response?.data.pipelines ?? [];
    const label = () => {
      const pipeline = groups().length === 1 ? groups()[0]?.pipelineName : '';
      const { search } = ctx.tool.data;
      if (pipeline && search)
        return t('crmTools.findInMatching', { pipeline, search });
      if (pipeline) return t('crmTools.findIn', { pipeline });
      if (search) return t('crmTools.findMatching', { search });
      return t('crmTools.find');
    };
    return (
      <BaseTool
        icon={Kanban}
        renderContext={ctx.renderContext}
        type="call"
        response={
          ctx.response ? (
            <PipelineEntriesToolResponse
              entries={groups().flatMap((group) => group.entries)}
              empty={t('crmTools.noEntries')}
            />
          ) : undefined
        }
      >
        <Label
          status={
            ctx.response
              ? t('crmTools.entries', { count: ctx.response.data.matched })
              : undefined
          }
        >
          {label()}
        </Label>
      </BaseTool>
    );
  },
});

const addToPipelineHandler = createToolRenderer({
  name: 'AddToPipeline',
  render: (ctx) => {
    const added = () => ctx.response?.data.added ?? [];
    return (
      <BaseTool
        icon={Kanban}
        renderContext={ctx.renderContext}
        type="call"
        response={
          ctx.response ? (
            <PipelineEntriesToolResponse
              entries={added()}
              empty={t('crmTools.nothingAdded')}
              noted={{
                entries: ctx.response.data.alreadyPresent ?? [],
                note: t('crmTools.alreadyIn'),
              }}
            />
          ) : undefined
        }
      >
        <Label
          status={
            ctx.response
              ? t('crmTools.entriesAdded', { count: added().length })
              : undefined
          }
        >
          {ctx.response
            ? added().length > 0
              ? t('crmTools.addedTo', {
                  names: added()
                    .map((entry) => recordName(entry.record))
                    .join(', '),
                })
              : t('crmTools.addedNothing')
            : t('crmTools.addRecords', { count: ctx.tool.data.entries.length })}
        </Label>
      </BaseTool>
    );
  },
});

const updatePipelineEntriesHandler = createToolRenderer({
  name: 'UpdatePipelineEntries',
  render: (ctx) => (
    <BaseTool
      icon={Kanban}
      renderContext={ctx.renderContext}
      type="call"
      response={
        ctx.response ? (
          <UpdatedEntriesToolResponse updated={ctx.response.data.updated} />
        ) : undefined
      }
    >
      <Label
        status={
          ctx.response
            ? t('crmTools.entries', { count: ctx.response.data.updated.length })
            : undefined
        }
      >
        {ctx.response
          ? t('crmTools.entriesUpdated')
          : t('crmTools.entriesUpdate')}
      </Label>
    </BaseTool>
  ),
});

const removeFromPipelineHandler = createToolRenderer({
  name: 'RemoveFromPipeline',
  render: (ctx) => (
    <BaseTool
      icon={Kanban}
      renderContext={ctx.renderContext}
      type="call"
      response={
        ctx.response ? (
          <PipelineEntriesToolResponse
            entries={ctx.response.data.removed}
            empty={t('crmTools.nothingRemoved')}
          />
        ) : undefined
      }
    >
      <Label
        status={
          ctx.response
            ? t('crmTools.entriesRemoved', {
                count: ctx.response.data.removed.length,
              })
            : undefined
        }
      >
        {ctx.response ? t('crmTools.removedFrom') : t('crmTools.removeFrom')}
      </Label>
    </BaseTool>
  ),
});

const createPipelineHandler = createToolRenderer({
  name: 'CreatePipeline',
  handleResponse: refreshPipelines,
  render: (ctx) => (
    <BaseTool
      icon={Kanban}
      renderContext={ctx.renderContext}
      type="call"
      response={
        ctx.response ? (
          <PipelinesToolResponse pipelines={[ctx.response.data.pipeline]} />
        ) : undefined
      }
    >
      <Label>
        {ctx.response
          ? t('crmTools.pipelineCreated', { name: ctx.tool.data.name })
          : t('crmTools.pipelineCreate', { name: ctx.tool.data.name })}
      </Label>
    </BaseTool>
  ),
});

const editPipelineHandler = createToolRenderer({
  name: 'EditPipeline',
  handleResponse: refreshPipelines,
  render: (ctx) => (
    <BaseTool
      icon={Kanban}
      renderContext={ctx.renderContext}
      type="call"
      response={
        ctx.response ? (
          <PipelinesToolResponse pipelines={[ctx.response.data.pipeline]} />
        ) : undefined
      }
    >
      <Label>
        {ctx.response
          ? t('crmTools.pipelineUpdated', {
              name: ctx.response.data.pipeline.name,
            })
          : t('crmTools.pipelineEdit')}
      </Label>
    </BaseTool>
  ),
});

const importCompaniesCsvHandler = createToolRenderer({
  name: 'ImportCompaniesCsv',
  handleResponse: refreshImported,
  render: (ctx) => (
    <BaseTool
      icon={FileCsv}
      renderContext={ctx.renderContext}
      type="call"
      response={
        ctx.response ? <Summary text={ctx.response.data.summary} /> : undefined
      }
    >
      <Label
        status={
          ctx.response
            ? t('crmTools.companiesCreated', {
                count: ctx.response.data.created,
              })
            : undefined
        }
      >
        {ctx.response
          ? t('crmTools.csvCompaniesDone')
          : t('crmTools.csvCompanies')}
      </Label>
    </BaseTool>
  ),
});

const importPipelineCsvHandler = createToolRenderer({
  name: 'ImportPipelineCsv',
  handleResponse: refreshImported,
  render: (ctx) => (
    <BaseTool
      icon={FileCsv}
      renderContext={ctx.renderContext}
      type="call"
      response={
        ctx.response ? <Summary text={ctx.response.data.summary} /> : undefined
      }
    >
      <Label
        status={
          ctx.response
            ? t('crmTools.entriesAdded', { count: ctx.response.data.added })
            : undefined
        }
      >
        {ctx.response
          ? t('crmTools.csvIntoDone', { name: ctx.response.data.pipelineName })
          : t('crmTools.csvInto')}
      </Label>
    </BaseTool>
  ),
});

const exportPipelineCsvHandler = createToolRenderer({
  name: 'ExportPipelineCsv',
  render: (ctx) => (
    <BaseTool
      icon={FileCsv}
      renderContext={ctx.renderContext}
      type="call"
      response={
        ctx.response ? <Summary text={ctx.response.data.summary} /> : undefined
      }
    >
      <Label
        status={
          ctx.response
            ? t('crmTools.entries', { count: ctx.response.data.rows })
            : undefined
        }
      >
        {ctx.response
          ? t('crmTools.csvExported', { name: ctx.response.data.fileName })
          : t('crmTools.csvExport')}
      </Label>
    </BaseTool>
  ),
});

export const pipelineToolHandlers = {
  ListPipelines: listPipelinesHandler,
  FindPipelineEntries: findPipelineEntriesHandler,
  AddToPipeline: addToPipelineHandler,
  UpdatePipelineEntries: updatePipelineEntriesHandler,
  RemoveFromPipeline: removeFromPipelineHandler,
  CreatePipeline: createPipelineHandler,
  EditPipeline: editPipelineHandler,
  ImportCompaniesCsv: importCompaniesCsvHandler,
  ImportPipelineCsv: importPipelineCsvHandler,
  ExportPipelineCsv: exportPipelineCsvHandler,
};
