import { describe, expect, it } from 'vitest';
import { mergeAgendaWindowGroups } from './create-agenda-grouping';

const day = (n: number) => new Date(2027, 0, n);
describe('private iCloud agenda landmarks', () => {
  it('does not collapse a private populated day into neighboring empty windows', () => {
    const windows = [
      {
        index: 0,
        value: {
          complete: true,
          groups: [{ start: day(1), end: day(1), events: [] }],
        },
      },
      {
        index: 1,
        value: {
          complete: true,
          groups: [{ start: day(2), end: day(2), events: [] }],
          privateDates: [day(2).getTime()],
        },
      },
      {
        index: 2,
        value: {
          complete: true,
          groups: [{ start: day(3), end: day(3), events: [] }],
        },
      },
    ];
    expect(
      mergeAgendaWindowGroups(windows, day(20)).map(
        (window) => window.groups.length
      )
    ).toEqual([1, 1, 1]);
  });
  it('still merges truly empty verified adjacent groups', () => {
    const windows = [
      {
        index: 0,
        value: {
          complete: true,
          groups: [{ start: day(1), end: day(1), events: [] }],
        },
      },
      {
        index: 1,
        value: {
          complete: true,
          groups: [{ start: day(2), end: day(2), events: [] }],
        },
      },
    ];
    const result = mergeAgendaWindowGroups(windows, day(20));
    expect(result.map((window) => window.groups.length)).toEqual([1, 0]);
    expect(result[0]?.groups[0]?.end).toEqual(day(2));
  });
});
