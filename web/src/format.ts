// Dates are plain 'YYYY-MM-DD' strings for the facility's calendar day.
// They are parsed and formatted in UTC so the browser's own time zone can never shift the day.

const pad = (n: number) => String(n).padStart(2, '0');

const toUtcDate = (date: string) => new Date(`${date}T12:00:00Z`);

export function addDays(date: string, days: number): string {
  const d = toUtcDate(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options });
const shortDay = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
const longDay = fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const weekdayOnly = fmt({ weekday: 'short' });
const monthOnly = fmt({ month: 'short' });

/** "Fri 4 Dec" */
export const formatDay = (date: string) => shortDay.format(toUtcDate(date)).replace(',', '');
/** "Friday, 4 December 2026" */
export const formatLongDay = (date: string) => longDay.format(toUtcDate(date)).replace(/^(\w+) /, '$1, ');
export const weekday = (date: string) => weekdayOnly.format(toUtcDate(date));
export const month = (date: string) => monthOnly.format(toUtcDate(date));
export const dayOfMonth = (date: string) => Number(date.slice(8, 10));

/** 24 -> "24:00", 8 -> "08:00" */
export const hourLabel = (hour: number) => `${pad(hour)}:00`;
/** "18:00–20:00" */
export const hourRange = (startHour: number, hours: number) => `${hourLabel(startHour)}–${hourLabel(startHour + hours)}`;

/** 2800 -> "€28.00" */
export const formatPrice = (cents: number) => `€${(cents / 100).toFixed(2)}`;

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
