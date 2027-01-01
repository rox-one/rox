import { describe, expect, it } from 'vitest';
import { agendaRows, shownStart, upcomingAgenda } from './agenda';

const now = new Date(2027, 0, 11, 12, 0);
const at = (day: number, hour: number) =>
  new Date(2027, 0, day, hour).toISOString();
const meeting = (id: string, start: string, end: string) => ({
  id,
  start,
  end,
  allDay: false,
});
const wholeDays = (id: string, start: string, end: string) => ({
  id,
  start,
  end,
  allDay: true,
});

describe('upcomingAgenda', () => {
  it('lists what is on and ahead by when it starts, and leaves out what is over', () => {
    const order = upcomingAgenda(
      [
        meeting('tomorrow', at(12, 9), at(12, 10)),
        meeting('over', at(11, 9), at(11, 10)),
        meeting('later', at(11, 15), at(11, 16)),
        meeting('on', at(11, 11), at(11, 13)),
      ],
      now
    ).map(({ id }) => id);
    expect(order).toEqual(['on', 'later', 'tomorrow']);
  });

  it('puts an event of whole days after the meetings of its day', () => {
    const order = upcomingAgenda(
      [
        wholeDays('trip', '2027-01-10', '2027-01-13'),
        meeting('tomorrow', at(12, 9), at(12, 10)),
        meeting('later', at(11, 15), at(11, 16)),
        wholeDays('yesterday', '2027-01-10', '2027-01-11'),
      ],
      now
    ).map(({ id }) => id);
    expect(order).toEqual(['later', 'trip', 'tomorrow']);
  });

  it('leaves out a time it cannot read', () => {
    expect(upcomingAgenda([meeting('broken', 'x', 'y')], now)).toEqual([]);
  });
});

describe('shownStart', () => {
  it('says today for whole days that began earlier', () => {
    const trip = wholeDays('trip', '2027-01-10', '2027-01-13');
    expect(shownStart(trip, now)).toBe('2027-01-11');
    const ahead = wholeDays('ahead', '2027-01-14', '2027-01-15');
    expect(shownStart(ahead, now)).toBe('2027-01-14');
  });
});

describe('agendaRows', () => {
  it('keeps two rows for calls and gives the rest to meetings', () => {
    expect(agendaRows(6, 9, 5)).toEqual({ meetings: 4, calls: 2 });
    expect(agendaRows(6, 9, 1)).toEqual({ meetings: 5, calls: 1 });
    expect(agendaRows(6, 1, 9)).toEqual({ meetings: 1, calls: 5 });
    expect(agendaRows(6, 0, 0)).toEqual({ meetings: 0, calls: 0 });
  });
});
