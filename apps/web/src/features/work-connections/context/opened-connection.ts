import { createSignal } from 'solid-js';
import type { WorkConnectionId } from '../core/work';

/**
 * The connection whose screen is open, or none for the list. Shared, so that
 * Home opens a connection's own screen and not only the page that lists them.
 */
const [openedConnection, setOpenedConnection] =
  createSignal<WorkConnectionId>();

export { openedConnection };

export const openConnection = (id: WorkConnectionId) => {
  setOpenedConnection(id);
};

export const closeConnection = () => {
  setOpenedConnection(undefined);
};
