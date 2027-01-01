import { describe, expect, it } from 'vitest';
import { combineLists, homeListStatus } from './home-list-state';

const EMPTY = { entities: [] };
const ROWS = { entities: ['row'] };
const answered = {
  data: EMPTY,
  error: null,
  fetchError: null,
  isPending: false,
  hasPageData: true,
};

describe('homeListStatus', () => {
  it('calls a list empty only once the server has answered', () => {
    expect(homeListStatus(answered)).toEqual({ status: 'ready', stale: false });
    expect(homeListStatus({ ...answered, hasPageData: false }).status).toBe(
      'loading'
    );
  });

  it('does not read rows while the first request is pending', () => {
    const pending = {
      ...answered,
      isPending: true,
      hasPageData: false,
      get data(): typeof EMPTY {
        throw new Error('not readable yet');
      },
    };
    expect(homeListStatus(pending).status).toBe('loading');
  });

  it('keeps saved rows on screen and says they are stale', () => {
    const fetchError = new Error('offline');
    expect(
      homeListStatus({
        ...answered,
        data: ROWS,
        hasPageData: false,
        fetchError,
      })
    ).toEqual({ status: 'ready', stale: true });
    expect(
      homeListStatus({ ...answered, hasPageData: false, fetchError }).status
    ).toBe('error');
  });
});

describe('combineLists', () => {
  const ready = { status: 'ready', stale: false } as const;
  const loading = { status: 'loading', stale: false } as const;
  const failed = { status: 'error', stale: false } as const;

  it('shows the rows that arrived and says another part failed', () => {
    expect(combineLists([ready, failed], true)).toEqual({
      status: 'ready',
      stale: true,
    });
    expect(combineLists([ready, loading], true)).toEqual(ready);
  });

  it('never tells a failure or a wait as an empty list', () => {
    expect(combineLists([ready, failed], false).status).toBe('error');
    expect(combineLists([ready, loading], false).status).toBe('loading');
    expect(combineLists([ready, ready], false)).toEqual(ready);
  });
});
