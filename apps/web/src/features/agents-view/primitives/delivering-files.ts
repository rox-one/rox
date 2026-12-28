import type { InputAttachmentData } from '@channel/Input/types';
import { createSignal } from 'solid-js';

/*
 * The files on their way to a session that is being created. They stay in the
 * composer until the session has them, and sending them again meanwhile would
 * start a second session with the same files. Kept outside the composer: it can
 * close and open again, with its stored files, while they are on their way.
 *
 * Counted, because a retry from a failed session can carry files that another
 * request took from the field meanwhile: the end of one is not the end of both.
 */
const [requests, setRequests] = createSignal<ReadonlyMap<string, number>>(
  new Map()
);

function count(files: readonly InputAttachmentData[], change: 1 | -1): void {
  setRequests((current) => {
    const next = new Map(current);
    for (const { id } of files) {
      const left = (next.get(id) ?? 0) + change;
      if (left > 0) next.set(id, left);
      else next.delete(id);
    }
    return next;
  });
}

export const markDelivering = (files: readonly InputAttachmentData[]) =>
  count(files, 1);

export const endDelivering = (files: readonly InputAttachmentData[]) =>
  count(files, -1);

export const hasDelivering = (files: readonly InputAttachmentData[]) =>
  files.some(({ id }) => requests().has(id));
