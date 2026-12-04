import { describe, expect, it } from 'vitest';
import type { Slot, SlotStatus } from './api';
import { buildTiles } from './slots';

const slots = (statuses: SlotStatus[], firstHour = 18): Slot[] =>
  statuses.map((status, i) => ({ startHour: firstHour + i, startsAt: '', endsAt: '', status }));

describe('buildTiles', () => {
  it('marks free, taken and past slots with a text label', () => {
    const tiles = buildTiles(slots(['past', 'taken', 'available']), 1, null);
    expect(tiles.map((t) => t.label)).toEqual(['Past', 'Taken', '+ Free']);
  });

  it('in 2-hour mode, a free slot followed by a taken one or by closing is "1 h only"', () => {
    const tiles = buildTiles(slots(['available', 'taken', 'available', 'available', 'available']), 2, null);
    expect(tiles.map((t) => [t.startHour, t.state, t.canStart])).toEqual([
      [18, 'one-hour-only', false],
      [19, 'taken', false],
      [20, 'free', true],
      [21, 'free', true],
      [22, 'one-hour-only', false], // last slot of the day: no next hour before closing
    ]);
  });

  it('selects the start and the second hour of a 2-hour booking', () => {
    const tiles = buildTiles(slots(['available', 'available', 'available']), 2, 18);
    expect(tiles.map((t) => t.label)).toEqual(['✓ Start', '✓ 2nd hour', '1 h only']);
  });
});
