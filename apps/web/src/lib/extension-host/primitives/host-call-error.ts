import type {
  CallError,
  CallErrorCode,
  Capability,
} from '@rox-one/extension-sdk';

/**
 * The SDK's error shape, thrown by refused host calls. `code` is one of the
 * SDK's `CallErrorCode` values, or a contract 6.6 code the server sent (such
 * as `too_late` for a card answer).
 */
export class HostCallError extends Error implements CallError {
  override readonly name = 'ExtensionError' as const;
  readonly code: CallErrorCode;
  constructor(
    code: CallErrorCode | (string & {}),
    readonly capability?: Capability
  ) {
    super(code);
    this.code = code as CallErrorCode;
  }
}

/**
 * The code of an error that is a refused call, not a fault of the package: an
 * SDK `CallError`, or one a sandboxed package passed through its Worker.
 */
export function refusalCode(error: unknown): string | undefined {
  if (!(error instanceof Error) || !('code' in error)) return undefined;
  const { code } = error;
  if (typeof code !== 'string') return undefined;
  if (error.name === 'ExtensionError') return code;
  // A Worker's own timeout and thrown error are faults; the rest are call codes.
  const passedOn = code !== 'handler_error' && code !== 'HANDLER_TIMEOUT';
  if (error.name === 'SandboxRpcError' && passedOn) return code;
  return undefined;
}
