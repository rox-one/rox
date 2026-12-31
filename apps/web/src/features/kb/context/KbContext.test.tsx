/** @vitest-environment jsdom */
import '@app/lib/i18n/vitest.setup';
import { createRoot } from 'solid-js';
import { beforeEach, expect, it, vi } from 'vitest';

const kbApi = vi.hoisted(() => ({
  createKbRecord: vi.fn(),
  invalidateKbAll: vi.fn(),
}));

vi.mock('../queries/use-kb', () => {
  const query = () => ({ data: undefined });
  return {
    ...kbApi,
    useKbBootstrapQuery: query,
    useKbRecordDetailQuery: query,
    useKbRecordsQuery: query,
    useKbTagsQuery: query,
  };
});

import { createKbContextValue } from './KbContext';

const file = (name: string) => new File(['text'], name, { type: 'text/plain' });

function openKb() {
  return createRoot(() => createKbContextValue());
}

/** Holds the list refresh after an upload until the test lets it finish. */
function holdRefresh() {
  let finish = () => {};
  kbApi.invalidateKbAll.mockReturnValue(
    new Promise<void>((resolve) => {
      finish = resolve;
    })
  );
  return () => finish();
}

beforeEach(() => {
  vi.clearAllMocks();
  kbApi.createKbRecord.mockImplementation(async ({ fileName }) => ({
    id: `record-${fileName}`,
  }));
});

it('opens the last uploaded record', async () => {
  const finishRefresh = holdRefresh();
  const kb = openKb();
  const upload = kb.captureFiles([file('a.txt'), file('b.txt')]);
  await vi.waitFor(() => expect(kbApi.invalidateKbAll).toHaveBeenCalled());
  finishRefresh();
  await upload;
  expect(kb.selectedRecordId()).toBe('record-b.txt');
});

it('keeps the record someone opened while the upload was finishing', async () => {
  const finishRefresh = holdRefresh();
  const kb = openKb();
  const upload = kb.captureFiles([file('a.txt')]);
  await vi.waitFor(() => expect(kbApi.invalidateKbAll).toHaveBeenCalled());
  kb.selectRecord('record-other');
  finishRefresh();
  await upload;
  expect(kb.selectedRecordId()).toBe('record-other');
});

it('opens nothing in a section someone moved to during the upload', async () => {
  const finishRefresh = holdRefresh();
  const kb = openKb();
  const upload = kb.captureFiles([file('a.txt')]);
  await vi.waitFor(() => expect(kbApi.invalidateKbAll).toHaveBeenCalled());
  kb.selectScope({ kind: 'inbox' });
  finishRefresh();
  await upload;
  expect(kb.selectedRecordId()).toBeUndefined();
});

it('opens nothing over a search started during the upload', async () => {
  const finishRefresh = holdRefresh();
  const kb = openKb();
  const upload = kb.captureFiles([file('a.txt')]);
  await vi.waitFor(() => expect(kbApi.invalidateKbAll).toHaveBeenCalled());
  kb.handleSearchInput('budget');
  finishRefresh();
  await upload;
  expect(kb.selectedRecordId()).toBeUndefined();
  expect(kb.searchText()).toBe('budget');
});
