/**
 * Delegation: one task, one preset, one agent run.
 *
 * The seed prompt layout and the status-advance rule are adapted from
 * get-bb/bb plugins/tasks/delegate/index.ts:100-135 and :340-348 (MIT,
 * Copyright (c) 2026 Michael Yong).
 *
 * The agent is NOT set as the task assignee: crates/agent_trigger starts its
 * own session on assignment (task_assignment.rs:71-86), which would make two
 * runs. The session links to the task through `agent_session.task_id`.
 */
import type { Host, ObjectRef, SessionSnapshot } from '@rox-one/extension-sdk';
import { ExtensionHostError, teamTasksHost } from './host-ports';

export type DelegationPreset = {
  name: string;
  agentId: string;
  instructions?: string;
};

export const PRESETS_KEY = 'delegation-presets';
export const PRESETS_STORAGE_KEY = 'presets/delegation';
export const ADVANCE_KEY = 'advance-status-on-delegate';
export const MAX_PRESETS = 20;
export const MAX_PRESET_NAME_LENGTH = 60;
export const MAX_PRESET_INSTRUCTIONS_LENGTH = 4000;

/** Statuses that advance to `in progress` on delegation (upstream rule). */
const ADVANCING = new Set(['backlog', 'todo', 'not started']);
const IN_PROGRESS = 'in progress';

function isValidPreset(value: unknown): value is DelegationPreset {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.name === 'string' &&
    candidate.name.trim().length > 0 &&
    typeof candidate.agentId === 'string' &&
    candidate.agentId.trim().length > 0
  );
}

export function normalizePresets(raw: unknown): DelegationPreset[] {
  if (!Array.isArray(raw)) return [];
  const result: DelegationPreset[] = [];
  for (const item of raw) {
    if (!isValidPreset(item)) continue;
    const instructions =
      typeof item.instructions === 'string' &&
      item.instructions.trim().length > 0
        ? item.instructions.trim().slice(0, MAX_PRESET_INSTRUCTIONS_LENGTH)
        : undefined;
    result.push({
      name: item.name.trim().slice(0, MAX_PRESET_NAME_LENGTH),
      agentId: item.agentId.trim(),
      ...(instructions ? { instructions } : {}),
    });
    if (result.length >= MAX_PRESETS) break;
  }
  return result;
}

export function presetsOf(host: Host): DelegationPreset[] {
  const value = host.settings.get<DelegationPreset[]>(PRESETS_KEY);
  return normalizePresets(value);
}

export async function loadStoredPresets(
  host: Host
): Promise<DelegationPreset[] | undefined> {
  try {
    const entry =
      await host.storage.get<DelegationPreset[]>(PRESETS_STORAGE_KEY);
    if (!entry) return undefined;
    return normalizePresets(entry.value);
  } catch {
    return undefined;
  }
}

export async function saveStoredPresets(
  host: Host,
  presets: readonly DelegationPreset[]
): Promise<DelegationPreset[]> {
  const normalized = normalizePresets(presets);
  await host.storage.set(PRESETS_STORAGE_KEY, normalized);
  try {
    await host.settings.set(PRESETS_KEY, normalized);
  } catch {
    // Package storage remains the source of truth when settings are read-only.
  }
  return normalized;
}

export async function resolvePresets(host: Host): Promise<DelegationPreset[]> {
  const stored = await loadStoredPresets(host);
  if (stored !== undefined) return stored;
  return presetsOf(host);
}

export function buildSeedPrompt(
  task: ObjectRef<'task'>,
  preset: DelegationPreset
): string {
  const sections = [
    `# Task: ${task.title}`,
    `Task id: ${task.id}`,
    'Work on this task. Report the result in your final message.',
  ];
  if (preset.instructions?.trim())
    sections.push('## Instructions', preset.instructions.trim());
  return sections.join('\n\n');
}

/** Starts without a known answer, kept over a reload of the page. */
type OpenStarts = Record<string, { key: string; at: number }>;

/** Longer than an unanswered start can still send its prompt by itself. */
const OPEN_START_MS = 60 * 60 * 1_000;

/** Codes that settle a call; after any other the work may still happen. */
const REFUSALS = new Set<unknown>([
  'permission_denied',
  'permission_revoked',
  'forbidden',
  'policy_denied',
  'quota_exceeded',
  'capability_unavailable',
  'invalid_input',
  'idempotency_key_reused',
  'not_found',
]);

function codeOf(error: unknown): unknown {
  return error instanceof Error && 'code' in error ? error.code : undefined;
}

/**
 * The record of a start. A repeat after a start without a known answer sends
 * its key again: the first prompt may still be on its way, and a new key would
 * do the work twice.
 */
async function openStart(
  host: Host,
  taskId: string,
  preset: DelegationPreset,
  newKey: string
) {
  const place = `open-starts/${taskId}`;
  const slot = JSON.stringify([preset.agentId, preset.name]);
  const stored = await host.storage.get<OpenStarts>(place);
  const open = Object.fromEntries(
    Object.entries(stored?.value ?? {}).filter(
      ([, start]) => Date.now() - start.at < OPEN_START_MS
    )
  );
  const key = open[slot]?.key ?? newKey;
  if (!open[slot]) {
    open[slot] = { key, at: Date.now() };
    await host.storage.set(place, open);
  }
  return {
    key,
    /** A record left behind only makes the next start answer with this run. */
    async close(): Promise<void> {
      const { [slot]: _, ...others } = open;
      try {
        if (Object.keys(others).length > 0) {
          await host.storage.set(place, others);
        } else {
          await host.storage.delete(place);
        }
      } catch (error) {
        host.log.warn('open start was not removed', { error: String(error) });
      }
    },
  };
}

async function startSession(
  host: Host,
  request: Parameters<Host['data']['sessions']['start']>[0]
): Promise<SessionSnapshot> {
  try {
    return await host.data.sessions.start(request);
  } catch (error) {
    throw codeOf(error) === 'host_unavailable'
      ? new ExtensionHostError('agent_not_ready')
      : error;
  }
}

/**
 * Starts at most one run for (task, preset, key). The idempotency key makes a
 * repeated click, command or event delivery return the same session.
 */
export async function delegate(
  host: Host,
  task: ObjectRef<'task'>,
  presetName: string,
  key: string
): Promise<SessionSnapshot> {
  const presets = await resolvePresets(host);
  const preset = presets.find((p) => p.name === presetName);
  if (!preset) throw new ExtensionHostError('preset_not_found');
  const current = await host.data.tasks.get(task.id);
  const open = await openStart(host, task.id, preset, key);
  try {
    const session = await startSession(host, {
      agentId: preset.agentId,
      taskId: task.id,
      instructions: buildSeedPrompt(task, preset),
      idempotencyKey: `rox.team-tasks:delegate:${task.id}:${preset.name}:${open.key}`,
    });
    // `sessions.start` with `taskId` must write agent_session.task_id; the
    // explicit link below repeats it so an older host still links the run.
    if (session.taskId !== task.id) {
      await teamTasksHost(host).sessions.setTask({
        sessionId: session.ref.id,
        taskId: task.id,
      });
    }
    if (
      host.settings.get<boolean>(ADVANCE_KEY) !== false &&
      ADVANCING.has(current.status.toLowerCase())
    ) {
      await host.data.tasks.update(task.id, { status: IN_PROGRESS });
    }
    await open.close();
    return session;
  } catch (error) {
    if (REFUSALS.has(codeOf(error))) await open.close();
    throw error;
  }
}

/** The newest session linked to the task, or undefined. */
export async function latestRun(
  host: Host,
  taskId: string
): Promise<SessionSnapshot | undefined> {
  const runs = await host.data.sessions.list({ taskId, limit: 20 });
  return runs[0];
}
