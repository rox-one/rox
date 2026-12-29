import { SERVER_HOSTS } from '@core/constant/servers';
import { fetchWithToken } from '@core/util/fetchWithToken';

const host = SERVER_HOSTS['calendar-service'];
const path = (id: string) => encodeURIComponent(id);
const json = (body: unknown, signal?: AbortSignal) => ({
  personalSession: true,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
  signal,
});

export interface ICloudConnection {
  id: string;
  login: string;
  generation: number;
  status: 'active' | 'reauth_required' | 'disconnected';
}
export interface ICloudCollection {
  id: string;
  displayName: string;
  selected: boolean;
  lastSyncedAt: string | null;
  canCreate?: boolean;
  canUpdate?: boolean;
  canDelete?: boolean;
  reconcilePending?: boolean;
}
export interface ICloudConnected {
  connectionId: string;
  generation: number;
  calendars: ICloudCollection[];
}
export type ICloudEventTime =
  | {
      kind: 'timed';
      startsAt: string;
      endsAt: string;
      timeZone?: string | null;
    }
  | { kind: 'allDay'; startDate: string; endDate: string };
export interface ICloudWriteRef {
  connectionId: string;
  generation: number;
  resourceId: string;
  etag: string;
  canUpdate: boolean;
  canDelete: boolean;
}
export interface ICloudEvent {
  collectionId: string;
  id: string;
  key: string;
  time: ICloudEventTime;
  title: string | null;
  description: string | null;
  location: string | null;
  status: 'confirmed' | 'tentative' | 'cancelled';
  writeRef?: ICloudWriteRef;
}
export interface ICloudEventsResponse {
  events: ICloudEvent[];
  unreadableResources: number;
  syncPending: boolean;
  partialCoverage: boolean;
}
export type ICloudRange = {
  startsAt: string;
  endsAt: string;
  startDate: string;
  endDate: string;
  floatingZone?: string;
};

export type ICloudTextChange =
  | { kind: 'set'; value: string }
  | { kind: 'clear' };
export type ICloudMutation =
  | {
      kind: 'create';
      time: ICloudEventTime;
      title: string;
      description?: string;
      location?: string;
    }
  | {
      kind: 'update';
      resourceId: string;
      etag: string;
      time?: ICloudEventTime;
      title?: string;
      description?: ICloudTextChange;
      location?: ICloudTextChange;
    }
  | { kind: 'delete'; resourceId: string; etag: string };
export interface ICloudWriteResponse {
  operationId: string;
  status:
    | 'confirmed'
    | 'conflict'
    | 'uncertain'
    | 'busy'
    | 'forbidden'
    | 'reauth_required';
}
// Independent personal-session APIs only. No app passwords in URL, query
// cache or legacy email/calendar mutation calls.
export const icloudCalendarClient = {
  availability: (signal?: AbortSignal) =>
    fetchWithToken<{ enabled: boolean; writesEnabled?: boolean }>(
      `${host}/icloud/availability`,
      {
        personalSession: true,
        signal,
      }
    ),
  connections: (signal?: AbortSignal) =>
    fetchWithToken<{ connections: ICloudConnection[] }>(
      `${host}/icloud/connections`,
      {
        personalSession: true,
        signal,
      }
    ),
  connect: (login: string, appPassword: string, signal?: AbortSignal) =>
    fetchWithToken<ICloudConnected>(`${host}/icloud/connect`, {
      method: 'POST',
      ...json({ login, appPassword }, signal),
    }),
  reconnect: (
    id: string,
    generation: number,
    login: string,
    appPassword: string,
    signal?: AbortSignal
  ) =>
    fetchWithToken<ICloudConnected>(`${host}/icloud/${path(id)}/reconnect`, {
      method: 'POST',
      ...json({ generation, login, appPassword }, signal),
    }),
  disconnect: (id: string, generation: number, signal?: AbortSignal) =>
    fetchWithToken<{ generation: number }>(
      `${host}/icloud/${path(id)}/disconnect`,
      {
        method: 'POST',
        ...json({ generation }, signal),
      }
    ),
  discover: (id: string, generation: number, signal?: AbortSignal) =>
    fetchWithToken<ICloudConnected>(`${host}/icloud/${path(id)}/discover`, {
      method: 'POST',
      ...json({ generation }, signal),
    }),
  calendars: (id: string, generation: number, signal?: AbortSignal) =>
    fetchWithToken<{ calendars: ICloudCollection[] }>(
      `${host}/icloud/${path(id)}/calendars?generation=${encodeURIComponent(generation)}`,
      {
        personalSession: true,
        signal,
      }
    ),
  select: (
    id: string,
    collection: string,
    generation: number,
    selected: boolean,
    signal?: AbortSignal
  ) =>
    fetchWithToken<null>(
      `${host}/icloud/${path(id)}/calendars/${path(collection)}/selection`,
      {
        method: 'PUT',
        ...json({ generation, selected }, signal),
      }
    ),
  sync: (
    id: string,
    collection: string,
    generation: number,
    startsAt: string,
    endsAt: string,
    signal?: AbortSignal
  ) =>
    fetchWithToken<null>(
      `${host}/icloud/${path(id)}/calendars/${path(collection)}/sync`,
      {
        method: 'POST',
        ...json({ generation, startsAt, endsAt }, signal),
      }
    ),
  write: (
    id: string,
    collection: string,
    generation: number,
    operationId: string,
    mutation: ICloudMutation,
    signal?: AbortSignal
  ) =>
    fetchWithToken<ICloudWriteResponse>(
      `${host}/icloud/${path(id)}/calendars/${path(collection)}/write`,
      { method: 'POST', ...json({ generation, operationId, mutation }, signal) }
    ),
  events: (
    id: string,
    generation: number,
    range: ICloudRange,
    signal?: AbortSignal
  ) =>
    fetchWithToken<ICloudEventsResponse>(`${host}/icloud/${path(id)}/events`, {
      method: 'POST',
      ...json({ generation, ...range }, signal),
    }),
};
