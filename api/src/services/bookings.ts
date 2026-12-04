import { config } from '../config';
import { pool, isPgError, PG_EXCLUSION_VIOLATION } from '../db/pool';
import { badRequest, conflict, notFound } from '../errors';
import type { CreateBookingInput } from '../validation';
import { getCourt } from './courts';

export type SlotStatus = 'available' | 'taken' | 'past';

export interface Slot {
  startHour: number;
  startsAt: Date;
  endsAt: Date;
  status: SlotStatus;
}

export interface Booking {
  id: number;
  courtId: number;
  courtName: string;
  courtSport: string;
  userId: number;
  // Local date and hour at the facility, for display. startsAt/endsAt are the exact instants (UTC).
  date: string;
  startHour: number;
  hours: number;
  startsAt: Date;
  endsAt: Date;
  priceCents: number;
  status: 'active' | 'cancelled';
  cancelledAt: Date | null;
}

const tz = () => config.facilityTimezone;

// $TZ is always the last parameter in the queries below.
const BOOKING_COLUMNS = (tzParam: string) => `
  b.id,
  b.court_id AS "courtId",
  c.name AS "courtName",
  c.sport AS "courtSport",
  b.user_id AS "userId",
  to_char(b.starts_at AT TIME ZONE ${tzParam}, 'YYYY-MM-DD') AS "date",
  extract(hour FROM b.starts_at AT TIME ZONE ${tzParam})::int AS "startHour",
  (extract(epoch FROM b.ends_at - b.starts_at) / 3600)::int AS "hours",
  b.starts_at AS "startsAt",
  b.ends_at AS "endsAt",
  b.price_cents AS "priceCents",
  b.status,
  b.cancelled_at AS "cancelledAt"`;

// The local date + hour at the facility, turned into an exact instant by Postgres.
// ($date::date + interval) is a local timestamp; AT TIME ZONE tz converts it to timestamptz.
const LOCAL_TO_INSTANT = (dateParam: string, hourParam: string, tzParam: string) =>
  `((${dateParam}::date + make_interval(hours => ${hourParam})) AT TIME ZONE ${tzParam})`;

export async function getAvailability(courtId: number, date: string): Promise<{ date: string; slots: Slot[] }> {
  const court = await getCourt(courtId);
  if (!court.isActive) throw conflict('COURT_INACTIVE', 'This court is not taking bookings.');

  const { rows } = await pool.query<Slot>(
    `WITH slots AS (
       SELECT h, ${LOCAL_TO_INSTANT('$2', 'h', '$5')} AS starts_at
       FROM generate_series($3::int, $4::int - 1) AS h
     )
     SELECT
       s.h AS "startHour",
       s.starts_at AS "startsAt",
       s.starts_at + interval '1 hour' AS "endsAt",
       CASE
         WHEN s.starts_at <= now() THEN 'past'
         WHEN EXISTS (
           SELECT 1 FROM bookings b
           WHERE b.court_id = $1
             AND b.status = 'active'
             AND tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(s.starts_at, s.starts_at + interval '1 hour', '[)')
         ) THEN 'taken'
         ELSE 'available'
       END AS status
     FROM slots s
     ORDER BY s.h`,
    [courtId, date, court.opensHour, court.closesHour, tz()],
  );
  return { date, slots: rows };
}

export async function createBooking(userId: number, input: CreateBookingInput): Promise<Booking> {
  const court = await getCourt(input.courtId);
  if (!court.isActive) throw conflict('COURT_INACTIVE', 'This court is not taking bookings.');

  if (input.startHour < court.opensHour || input.startHour + input.hours > court.closesHour) {
    throw badRequest(
      'OUTSIDE_OPENING_HOURS',
      `${court.name} is open ${pad(court.opensHour)}:00-${pad(court.closesHour)}:00. The booking must fit inside these hours.`,
    );
  }

  // Calendar check in the facility's time zone, using the database clock like the other time rules.
  const { rows: window } = await pool.query<{ tooFar: boolean }>(
    `SELECT $1::date >= (now() AT TIME ZONE $2)::date + $3::int AS "tooFar"`,
    [input.date, tz(), config.bookingWindowDays],
  );
  if (window[0]?.tooFar) {
    throw badRequest(
      'BOOKING_TOO_FAR_AHEAD',
      `Bookings open ${config.bookingWindowDays} days ahead. Please pick an earlier date.`,
    );
  }

  try {
    // The "in the past" check uses the database clock (now()), the same clock as the cancellation rule.
    // No row inserted means the start time has already passed.
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO bookings (court_id, user_id, starts_at, ends_at, price_cents)
       SELECT $1, $2, t.s, t.s + make_interval(hours => $5), $6
       FROM (SELECT ${LOCAL_TO_INSTANT('$3', '$4', '$7')} AS s) t
       WHERE t.s > now()
       RETURNING id`,
      [court.id, userId, input.date, input.startHour, input.hours, court.hourlyPriceCents * input.hours, tz()],
    );
    if (!rows[0]) throw badRequest('BOOKING_IN_PAST', 'You cannot book a time that has already started.');
    return getBooking(rows[0].id);
  } catch (err) {
    // The exclusion constraint bookings_no_overlap rejected an overlapping active booking.
    // This is what stops double bookings, including two requests at the same instant.
    if (isPgError(err, PG_EXCLUSION_VIOLATION)) {
      throw conflict('SLOT_TAKEN', 'This time is already booked. Please pick another slot.');
    }
    throw err;
  }
}

export async function getBooking(id: number): Promise<Booking> {
  const { rows } = await pool.query<Booking>(
    `SELECT ${BOOKING_COLUMNS('$2')}
     FROM bookings b JOIN courts c ON c.id = b.court_id
     WHERE b.id = $1`,
    [id, tz()],
  );
  if (!rows[0]) throw notFound('BOOKING_NOT_FOUND', 'Booking not found.');
  return rows[0];
}

// Upcoming = not finished yet (includes a booking that is in progress). Past = already ended.
export async function listUserBookings(userId: number): Promise<{ upcoming: Booking[]; past: Booking[] }> {
  const { rows } = await pool.query<Booking & { isPast: boolean }>(
    `SELECT ${BOOKING_COLUMNS('$2')}, b.ends_at <= now() AS "isPast"
     FROM bookings b JOIN courts c ON c.id = b.court_id
     WHERE b.user_id = $1
     ORDER BY b.starts_at`,
    [userId, tz()],
  );
  const strip = ({ isPast: _isPast, ...b }: Booking & { isPast: boolean }): Booking => b;
  return {
    upcoming: rows.filter((r) => !r.isPast).map(strip),
    past: rows
      .filter((r) => r.isPast)
      .map(strip)
      .reverse(),
  };
}

export async function cancelBooking(userId: number, bookingId: number): Promise<Booking> {
  // One conditional UPDATE: the rule is checked and applied in the same statement,
  // so there is no gap between "check the time" and "cancel".
  const { rows } = await pool.query<{ id: number }>(
    `UPDATE bookings
     SET status = 'cancelled', cancelled_at = now()
     WHERE id = $1
       AND user_id = $2
       AND status = 'active'
       AND starts_at - now() >= make_interval(hours => $3)
     RETURNING id`,
    [bookingId, userId, config.cancellationWindowHours],
  );
  if (rows[0]) return getBooking(rows[0].id);

  // Nothing updated: find out why, to return a clear error.
  const { rows: found } = await pool.query<{ userId: number; status: string }>(
    'SELECT user_id AS "userId", status FROM bookings WHERE id = $1',
    [bookingId],
  );
  const booking = found[0];
  // Another user's booking looks the same as a missing one, so IDs of other people's bookings are not revealed.
  if (!booking || booking.userId !== userId) throw notFound('BOOKING_NOT_FOUND', 'Booking not found.');
  if (booking.status === 'cancelled') throw conflict('ALREADY_CANCELLED', 'This booking is already cancelled.');
  throw conflict(
    'CANCELLATION_WINDOW_CLOSED',
    `Bookings can be cancelled up to ${config.cancellationWindowHours} hours before they start. This one starts too soon.`,
  );
}

export interface DayReport {
  date: string;
  bookings: (Booking & { userName: string; userEmail: string })[];
  activeBookings: number;
  totalRevenueCents: number;
}

// All bookings that start on the given local day, across all courts (including inactive ones).
// Expected revenue counts active bookings only, at the price stored on each booking.
export async function getDayReport(date: string): Promise<DayReport> {
  const { rows } = await pool.query<Booking & { userName: string; userEmail: string }>(
    `SELECT ${BOOKING_COLUMNS('$2')}, u.name AS "userName", u.email AS "userEmail"
     FROM bookings b
     JOIN courts c ON c.id = b.court_id
     JOIN users u ON u.id = b.user_id
     WHERE b.starts_at >= ($1::date::timestamp AT TIME ZONE $2)
       AND b.starts_at <  (($1::date + 1)::timestamp AT TIME ZONE $2)
     ORDER BY c.name, b.starts_at`,
    [date, tz()],
  );
  const active = rows.filter((b) => b.status === 'active');
  return {
    date,
    bookings: rows,
    activeBookings: active.length,
    totalRevenueCents: active.reduce((sum, b) => sum + b.priceCents, 0),
  };
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}
