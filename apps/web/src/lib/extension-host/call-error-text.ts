/** Words for the codes a refused host call carries, so no toast shows a bare code. */
import { type TranslationKey, t } from '@app/lib/i18n';

const REASON_KEYS = new Map<string, TranslationKey>([
  ['permission_denied', 'extensionHost.reasonPermission'],
  ['permission_revoked', 'extensionHost.reasonPermission'],
  ['forbidden', 'extensionHost.reasonForbidden'],
  ['policy_denied', 'extensionHost.reasonForbidden'],
  ['quota_exceeded', 'extensionHost.reasonQuota'],
  ['host_unavailable', 'extensionHost.reasonUnavailable'],
  ['capability_unavailable', 'extensionHost.reasonUnsupported'],
  ['invalid_input', 'extensionHost.reasonInvalid'],
  ['idempotency_key_reused', 'extensionHost.reasonInvalid'],
  ['not_found', 'extensionHost.reasonNotFound'],
  ['deactivated', 'extensionHost.reasonOff'],
  ['unknown', 'extensionHost.reasonUnknown'],
]);

/** The reason a code stands for, to follow a colon. Undefined for an unknown code. */
export function callErrorReason(code: string): string | undefined {
  const key = REASON_KEYS.get(code);
  return key && t(key);
}

/** Packages pass a caught error's code as `reason`; `params` with it in words. */
export function withReadableReason<
  T extends Record<string, string | number> | undefined,
>(params: T): T {
  if (typeof params?.reason !== 'string') return params;
  const reason = callErrorReason(params.reason);
  return reason ? { ...params, reason } : params;
}

/**
 * What to tell a person whose command or object action failed. A package's own
 * `error_<code>` message wins, then the host's reason for the code.
 */
export function actionFailureText(
  namespace: string,
  code: string | undefined
): string {
  if (code === undefined) return t('extensionHost.actionFailed');
  const ownKey = `${namespace}.error_${code}`;
  // Package keys are generated per package; `t` answers a missing one with the key.
  const own = t(ownKey as TranslationKey);
  if (own !== ownKey) return own;
  const reason = callErrorReason(code);
  return reason
    ? t('extensionHost.actionFailedReason', { reason })
    : t('extensionHost.actionFailed');
}
