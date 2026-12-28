import type { InputAttachmentData } from '@channel/Input/types';
import { createSignal } from 'solid-js';

/*
 * The files on their way to a session that is being created. They stay in the
 * composer until the session has them, and sending them again meanwhile would
 * start a second session with the same files. Kept outside the composer: it can
 * close and open again, with its stored files, while they are on their way.
 */
const [delivering, setDelivering] = createSignal<ReadonlySet<string>>(
  new Set()
);

export function markDelivering(files: readonly InputAttachmentData[]): void {
  setDelivering((ids) => new Set([...ids, ...files.map((file) => file.id)]));
}

export function endDelivering(files: readonly InputAttachmentData[]): void {
  const ended = new Set(files.map((file) => file.id));
  setDelivering((ids) => new Set([...ids].filter((id) => !ended.has(id))));
}

export function hasDelivering(files: readonly InputAttachmentData[]): boolean {
  return files.some((file) => delivering().has(file.id));
}
