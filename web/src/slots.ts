import type { Slot } from './api';

export type TileState = 'free' | 'selected' | 'taken' | 'past' | 'one-hour-only';

export interface Tile {
  startHour: number;
  state: TileState;
  /** Text shown under the time, so the state never depends on colour alone. */
  label: string;
  /** Whether clicking this tile picks it as the start of the booking. */
  canStart: boolean;
}

// Turns the API's slots into what the grid shows for a 1- or 2-hour booking.
// A 2-hour booking needs this slot and the next one free; otherwise the slot is "1 h only".
export function buildTiles(slots: Slot[], hours: 1 | 2, selectedStart: number | null): Tile[] {
  const byHour = new Map(slots.map((s) => [s.startHour, s]));

  return slots.map((slot) => {
    const next = byHour.get(slot.startHour + 1);
    const canStart = slot.status === 'available' && (hours === 1 || next?.status === 'available');
    const isStart = selectedStart === slot.startHour;
    const isSecond = hours === 2 && selectedStart !== null && selectedStart + 1 === slot.startHour;

    if (isStart || isSecond) {
      const label = hours === 1 ? '✓ Selected' : isStart ? '✓ Start' : '✓ 2nd hour';
      return { startHour: slot.startHour, state: 'selected', label, canStart };
    }
    if (slot.status === 'past') return { startHour: slot.startHour, state: 'past', label: 'Past', canStart };
    if (slot.status === 'taken') return { startHour: slot.startHour, state: 'taken', label: 'Taken', canStart };
    if (!canStart) return { startHour: slot.startHour, state: 'one-hour-only', label: '1 h only', canStart };
    return { startHour: slot.startHour, state: 'free', label: '+ Free', canStart };
  });
}

export function canStartAt(slots: Slot[], hours: 1 | 2, startHour: number): boolean {
  return buildTiles(slots, hours, null).some((t) => t.startHour === startHour && t.canStart);
}
