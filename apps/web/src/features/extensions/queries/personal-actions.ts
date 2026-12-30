import { documentStorageTransport, type ExtensionTransport } from '@queries/extensions/client';
import { err, ok } from 'neverthrow';

export type PersonalAction = {
  action_id: string;
  version: number;
  activation_epoch: number;
  name: string;
  recipe: string;
  digest: string;
  activated_at: string | null;
  expires_at: string;
};
export type PersonalActionContent = Pick<PersonalAction, 'name' | 'recipe'>;
export type PersonalActionIdentity = Pick<PersonalAction, 'version' | 'digest' | 'activation_epoch'>;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isPersonalAction(value: unknown): value is PersonalAction {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<PersonalAction>;
  return typeof row.action_id === 'string' && uuid.test(row.action_id)
    && typeof row.name === 'string' && /^[a-zA-Z0-9 _-]{1,64}$/.test(row.name)
    && typeof row.recipe === 'string' && new TextEncoder().encode(row.recipe).length <= 8192
    && typeof row.digest === 'string' && /^[0-9a-f]{64}$/.test(row.digest)
    && Number.isSafeInteger(row.version) && row.version! >= 1 && row.version! <= 20
    && Number.isSafeInteger(row.activation_epoch) && row.activation_epoch! >= 0
    && (row.activated_at === null || typeof row.activated_at === 'string' && Number.isFinite(Date.parse(row.activated_at)))
    && typeof row.expires_at === 'string' && Number.isFinite(Date.parse(row.expires_at));
}

/** Only server-returned identities are accepted by the management client. */
export function actionIdentity(row: PersonalAction): PersonalActionIdentity {
  return { version: row.version, digest: row.digest, activation_epoch: row.activation_epoch };
}

export function personalActionClient(send: ExtensionTransport = documentStorageTransport) {
  const path = (profile: string) => `/profiles/${encodeURIComponent(profile)}/personal-actions`;
  async function mutate(profile: string, suffix: string, body: object, signal?: AbortSignal) {
    const result = await send({ method: 'POST', path: path(profile) + suffix, body, signal });
    if (result.isErr()) return err(result.error);
    return isPersonalAction(result.value) ? ok(result.value) : err({ code: 'invalid_response' });
  }
  return {
    async list(profile: string, signal?: AbortSignal) {
      const result = await send({ method: 'GET', path: path(profile), signal });
      if (result.isErr()) return err(result.error);
      return Array.isArray(result.value) && result.value.length <= 10 && result.value.every(isPersonalAction)
        ? ok(result.value) : err({ code: 'invalid_response' });
    },
    create: (profile: string, content: PersonalActionContent, signal?: AbortSignal) =>
      mutate(profile, '', { name: content.name, recipe: content.recipe }, signal),
    edit: (profile: string, old: PersonalAction, content: PersonalActionContent, signal?: AbortSignal) =>
      mutate(profile, `/${encodeURIComponent(old.action_id)}/versions`, { expected: actionIdentity(old), content: { name: content.name, recipe: content.recipe } }, signal),
    activate: (profile: string, row: PersonalAction, signal?: AbortSignal) =>
      mutate(profile, `/${encodeURIComponent(row.action_id)}/activate`, actionIdentity(row), signal),
    revoke: (profile: string, row: PersonalAction, signal?: AbortSignal) =>
      mutate(profile, `/${encodeURIComponent(row.action_id)}/revoke`, actionIdentity(row), signal),
  };
}
