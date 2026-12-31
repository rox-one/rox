import { openEntityInSplit } from '@app/features/activity/open-entity-in-split';
import { ActivityTimelineRow } from '@app/features/activity/views/activity-timeline-row';
import { ProjectChip } from '@app/features/projects/components/project-chip';
import type { ProjectSection } from '@app/features/projects/core/project';
import { projectActivityEvent } from '@app/features/projects/core/project-activity';
import { openProject } from '@app/features/projects/open-project';
import { refreshProjectQueries } from '@app/features/projects/queries/project-revalidation';
import { t } from '@app/lib/i18n';
import { useSplitLayout } from '@components/app/split-layout/layout';
import { StaticMarkdownContext } from '@core/component/LexicalMarkdown/component/core/StaticMarkdown';
import ProjectIcon from '@icon/system/regular/cube.svg';
import type { NamedTool } from '@service-cognition/generated/tools/tool';
import { createSignal, For, type JSX, Show } from 'solid-js';
import { BaseTool } from './BaseTool';
import { Tool } from './Tool';
import { createToolRenderer, type RenderContext } from './ToolRenderer';
import { accessLabel, linkScopeLabel } from './tool-labels';

type ProjectDetails = NamedTool<'CreateInitiative', 'response'>['data'];

/** The written project's reads, and lists the cache cannot keep, read again. */
async function refreshWrittenProject(context: {
  tool: { data: { initiativeId: string } };
}): Promise<void> {
  await refreshProjectQueries([context.tool.data.initiativeId]);
}

/** A delete's answer does not name its project. */
async function refreshAfterProjectDelete(): Promise<void> {
  await refreshProjectQueries(null);
}

/** How many were found, `50+` when the tool returned only the first ones. */
function foundLabel(
  what: 'projects' | 'changes',
  count = 0,
  truncated = false
): string {
  const projects = what === 'projects';
  if (truncated)
    return projects
      ? t('chatTools.projectsOrMore', { count })
      : t('chatTools.changesOrMore', { count });
  return projects
    ? t('chatTools.projects', { count })
    : t('chatTools.changes', { count });
}

function ProjectLink(props: {
  id: string;
  name?: string;
  section?: ProjectSection;
}) {
  const layout = useSplitLayout();
  return (
    <ProjectChip
      reference={{
        state: 'visible',
        id: props.id,
        name: props.name ?? t('chatTools.projectFallback'),
      }}
      onOpen={(id, event) =>
        openProject(layout, id, {
          section: props.section,
          newSplit: event.shiftKey,
        })
      }
    />
  );
}

/** Every response remains inspectable, including empty results and partial batch outcomes. */
function ProjectToolCard(props: {
  label: string;
  status?: string;
  renderContext: RenderContext['renderContext'];
  result?: unknown;
  hasResult: boolean;
  projectId?: string | null;
  section?: ProjectSection;
  children?: JSX.Element;
}) {
  const [expanded, setExpanded] = createSignal(false);
  return (
    <BaseTool
      type="call"
      icon={ProjectIcon}
      renderContext={props.renderContext}
      response={
        props.hasResult && expanded() ? (
          <StaticMarkdownContext>
            <div class="max-h-96 space-y-3 overflow-y-auto">
              {props.children}
              <details class="text-xs">
                <summary class="select-none text-ink-muted">
                  {t('chatTools.resultData')}
                </summary>
                <pre class="mt-2 whitespace-pre-wrap break-all rounded-md bg-surface-2 p-2 text-ink-muted">
                  {JSON.stringify(props.result, null, 2)}
                </pre>
              </details>
            </div>
          </StaticMarkdownContext>
        ) : undefined
      }
    >
      <div class="flex min-w-0 flex-1 items-center justify-between gap-3">
        <div class="flex min-w-0 items-center gap-2">
          <span class="truncate">{props.label}</span>
          <Show when={props.projectId}>
            {(id) => <ProjectLink id={id()} section={props.section} />}
          </Show>
        </div>
        <Tool.ResultToggle
          expanded={expanded()}
          onToggle={() => setExpanded((value) => !value)}
          showToggle={props.hasResult}
          status={
            props.hasResult ? (props.status ?? t('chatTools.done')) : undefined
          }
        />
      </div>
    </BaseTool>
  );
}

function ProjectDetailsResult(props: { project: ProjectDetails }) {
  return (
    <div class="space-y-2">
      <ProjectLink id={props.project.initiativeId} name={props.project.name} />
      <p class="text-xs text-ink-muted">
        {t('chatTools.tasks', { count: props.project.taskCount })} ·{' '}
        {t('chatTools.members', { count: props.project.memberIds.length })} ·{' '}
        {t('chatTools.accessLine', {
          access: accessLabel(props.project.access),
        })}
      </p>
      <p class="text-xs text-ink-muted">
        {t('chatTools.teamAccessLine', {
          access: accessLabel(props.project.teamAccess),
        })}{' '}
        ·{' '}
        {props.project.linkScope
          ? t('chatTools.linkAccessLine', {
              who: linkScopeLabel(props.project.linkScope),
              access: accessLabel(props.project.linkAccess ?? 'view'),
            })
          : t('chatTools.linkAccessOff')}
      </p>
    </div>
  );
}

export const initiativeToolHandlers = {
  ListInitiatives: createToolRenderer({
    name: 'ListInitiatives',
    render: (ctx) => (
      <ProjectToolCard
        label={t('chatTools.findProjects')}
        renderContext={ctx.renderContext}
        hasResult={!!ctx.response}
        result={ctx.response?.data}
        status={foundLabel(
          'projects',
          ctx.response?.data.projects.length,
          ctx.response?.data.truncated
        )}
      >
        <Show
          when={ctx.response?.data.projects.length}
          fallback={
            <p class="text-xs text-ink-muted">{t('chatTools.noProjects')}</p>
          }
        >
          <Tool.List>
            <For each={ctx.response?.data.projects}>
              {(project) => (
                <Tool.ListItem>
                  <div class="flex items-center justify-between gap-2">
                    <ProjectLink
                      id={project.initiativeId}
                      name={project.name}
                    />
                    <span class="shrink-0 text-ink-muted">
                      {t('chatTools.tasksDone', {
                        done: project.completedTaskCount,
                        total: project.taskCount,
                      })}
                    </span>
                  </div>
                </Tool.ListItem>
              )}
            </For>
          </Tool.List>
        </Show>
      </ProjectToolCard>
    ),
  }),
  ReadInitiative: createToolRenderer({
    name: 'ReadInitiative',
    render: (ctx) => (
      <ProjectToolCard
        label={t('chatTools.readProject')}
        renderContext={ctx.renderContext}
        hasResult={!!ctx.response}
        result={ctx.response?.data}
        projectId={ctx.tool.data.initiativeId}
      >
        <Show when={ctx.response?.data.project}>
          {(project) => <ProjectDetailsResult project={project()} />}
        </Show>
      </ProjectToolCard>
    ),
  }),
  CreateInitiative: createToolRenderer({
    name: 'CreateInitiative',
    handleResponse: refreshWrittenProject,
    render: (ctx) => (
      <ProjectToolCard
        label={t('chatTools.createProject', { name: ctx.tool.data.name })}
        renderContext={ctx.renderContext}
        hasResult={!!ctx.response}
        result={ctx.response?.data}
      >
        <Show when={ctx.response?.data}>
          {(project) => <ProjectDetailsResult project={project()} />}
        </Show>
      </ProjectToolCard>
    ),
  }),
  UpdateInitiative: createToolRenderer({
    name: 'UpdateInitiative',
    handleResponse: refreshWrittenProject,
    render: (ctx) => (
      <ProjectToolCard
        label={t('chatTools.updateProject')}
        renderContext={ctx.renderContext}
        hasResult={!!ctx.response}
        result={ctx.response?.data}
        projectId={ctx.tool.data.initiativeId}
      >
        <Show when={ctx.response?.data}>
          {(project) => <ProjectDetailsResult project={project()} />}
        </Show>
      </ProjectToolCard>
    ),
  }),
  DeleteInitiative: createToolRenderer({
    name: 'DeleteInitiative',
    handleResponse: refreshAfterProjectDelete,
    render: (ctx) => (
      <ProjectToolCard
        label={t('chatTools.deleteProject')}
        renderContext={ctx.renderContext}
        hasResult={!!ctx.response}
        result={ctx.response?.data}
        status={
          ctx.response
            ? ctx.response.data.success
              ? t('chatTools.projectDeletedStatus')
              : t('chatTools.projectNotDeletedStatus')
            : undefined
        }
      >
        <p class="text-xs text-ink-muted">
          {ctx.response?.data.success
            ? t('chatTools.projectDeleted')
            : t('chatTools.projectNotDeleted')}
        </p>
      </ProjectToolCard>
    ),
  }),
  UpdateInitiativeSharing: createToolRenderer({
    name: 'UpdateInitiativeSharing',
    handleResponse: refreshWrittenProject,
    render: (ctx) => (
      <ProjectToolCard
        label={t('chatTools.updateProjectSharing')}
        renderContext={ctx.renderContext}
        hasResult={!!ctx.response}
        result={ctx.response?.data}
        projectId={ctx.tool.data.initiativeId}
      >
        <Show when={ctx.response?.data}>
          {(project) => <ProjectDetailsResult project={project()} />}
        </Show>
      </ProjectToolCard>
    ),
  }),
  ReadInitiativeActivity: createToolRenderer({
    name: 'ReadInitiativeActivity',
    render: (ctx) => (
      <ProjectToolCard
        label={t('chatTools.readProjectActivity')}
        section="overview"
        renderContext={ctx.renderContext}
        hasResult={!!ctx.response}
        result={ctx.response?.data}
        projectId={ctx.tool.data.initiativeId}
        status={foundLabel(
          'changes',
          ctx.response?.data.records.length,
          ctx.response?.data.truncated
        )}
      >
        <Show
          when={ctx.response?.data.records.length}
          fallback={
            <p class="text-xs text-ink-muted">{t('chatTools.noActivity')}</p>
          }
        >
          <For each={ctx.response?.data.records}>
            {(record) => (
              <ActivityTimelineRow
                entry={{
                  kind: 'single',
                  event: projectActivityEvent(
                    ctx.tool.data.initiativeId,
                    record
                  ),
                }}
                showActor={false}
                onOpen={openEntityInSplit}
              />
            )}
          </For>
        </Show>
      </ProjectToolCard>
    ),
  }),
};
