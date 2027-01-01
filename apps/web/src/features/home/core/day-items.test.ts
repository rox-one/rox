import type { EntityData } from '@entity';
import { describe, expect, it } from 'vitest';
import { agentItems, meetingItems, taskItems } from './day-items';

const at = (hour: number, day = 11) => new Date(2027, 0, day, hour);
const now = at(12);

it('keeps today meetings and puts whole days apart', () => {
  const event = (id: string, start: string, end: string, allDay = false) => ({
    id,
    title: id,
    start,
    end,
    allDay,
  });
  const { timed, untimed } = meetingItems(
    [
      event('now', at(11).toISOString(), at(13).toISOString()),
      event('tomorrow', at(11, 12).toISOString(), at(13, 12).toISOString()),
      event('trip', '2027-01-10', '2027-01-13', true),
      event('yesterday', '2027-01-10', '2027-01-11', true),
    ],
    now
  );
  expect(timed).toMatchObject([{ id: 'now', live: true }]);
  expect(untimed.map(({ id }) => id)).toEqual(['trip']);
});

it('places a deadline with an hour and lists late tasks first', () => {
  const task = (id: string, due: Date | undefined, timed = false) => ({
    id,
    title: id,
    due,
    timed,
  });
  const { timed, untimed } = taskItems(
    [
      task('none', undefined),
      task('today', at(0)),
      task('late', at(0, 8)),
      task('late-with-hour', at(15, 10), true),
      task('missed', at(10), true),
      task('ahead', at(18), true),
      task('tomorrow', at(0, 12)),
    ],
    now
  );
  expect(timed).toMatchObject([
    { id: 'missed', urgent: true },
    { id: 'ahead', urgent: false },
  ]);
  expect(untimed.map(({ id, daysLate }) => [id, daysLate])).toEqual([
    ['late', 3],
    ['late-with-hour', 1],
    ['today', 0],
  ]);
});

describe('agentItems', () => {
  const session = (
    id: string,
    createdAt: Date,
    updatedAt: Date,
    turnState = 'idle'
  ) =>
    ({
      type: 'agent_session',
      id,
      name: id,
      ownerId: 'viewer',
      botId: 'bot',
      status: 'idle',
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
      turnState,
    }) satisfies EntityData;

  it('draws the work of today, those that wait first', () => {
    const items = agentItems(
      [
        session('done', at(9), at(10)),
        session('working', at(11), at(11), 'running'),
        session('waiting', at(8), at(9), 'blocked'),
        session('old', at(9, 1), at(10, 1)),
      ],
      now
    );
    expect(items.map(({ id }) => id)).toEqual(['waiting', 'working', 'done']);
    expect(items[1]).toMatchObject({ live: true, end: now.getTime() });
  });

  it('claims no more than the last work of an older session', () => {
    const [item] = agentItems([session('a', at(9, 8), at(10))], now);
    expect(item).toMatchObject({
      start: at(10).getTime(),
      end: at(10).getTime(),
    });
  });
});
