import bcrypt from 'bcryptjs';
import { config } from '../config';
import { pool } from './pool';

// Demo data. Runs on every `docker compose up`, but only fills an empty database,
// so restarting the stack never duplicates rows or overwrites changes made in the app.

const users = [
  { email: 'admin@courtly.test', name: 'Ana Admin', password: 'admin123', role: 'admin' },
  { email: 'alice@courtly.test', name: 'Alice Silva', password: 'alice123', role: 'user' },
  { email: 'bob@courtly.test', name: 'Bob Costa', password: 'bob123', role: 'user' },
] as const;

const courts = [
  { name: 'Padel 1', sport: 'padel', hourlyPriceCents: 2400, opensHour: 8, closesHour: 23, isActive: true },
  { name: 'Padel 2', sport: 'padel', hourlyPriceCents: 2400, opensHour: 8, closesHour: 23, isActive: true },
  { name: 'Tennis Clay', sport: 'tennis', hourlyPriceCents: 1800, opensHour: 7, closesHour: 22, isActive: true },
  { name: 'Squash', sport: 'squash', hourlyPriceCents: 1200, opensHour: 9, closesHour: 21, isActive: false },
];

// Bookings are placed relative to "today" in the facility's time zone,
// so the demo always has upcoming and past bookings.
const bookings = [
  { court: 'Padel 1', user: 'alice@courtly.test', dayOffset: 1, startHour: 10, hours: 2, status: 'active' },
  { court: 'Padel 1', user: 'bob@courtly.test', dayOffset: 1, startHour: 18, hours: 1, status: 'active' },
  { court: 'Padel 2', user: 'bob@courtly.test', dayOffset: 1, startHour: 10, hours: 1, status: 'active' },
  { court: 'Tennis Clay', user: 'alice@courtly.test', dayOffset: 2, startHour: 9, hours: 1, status: 'active' },
  { court: 'Tennis Clay', user: 'bob@courtly.test', dayOffset: 1, startHour: 12, hours: 2, status: 'cancelled' },
  { court: 'Padel 2', user: 'alice@courtly.test', dayOffset: -1, startHour: 19, hours: 2, status: 'active' },
  { court: 'Squash', user: 'bob@courtly.test', dayOffset: -3, startHour: 17, hours: 1, status: 'active' },
] as const;

async function seed(): Promise<void> {
  const { rows } = await pool.query<{ count: string }>('SELECT count(*) FROM users');
  if (Number(rows[0]?.count) > 0) {
    console.log('Seed skipped: database already has data');
    return;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const userIds = new Map<string, number>();
    for (const u of users) {
      const hash = await bcrypt.hash(u.password, 10);
      const res = await client.query<{ id: number }>(
        'INSERT INTO users (email, name, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id',
        [u.email, u.name, hash, u.role],
      );
      userIds.set(u.email, res.rows[0]!.id);
    }

    const courtIds = new Map<string, { id: number; price: number }>();
    for (const c of courts) {
      const res = await client.query<{ id: number }>(
        `INSERT INTO courts (name, sport, hourly_price_cents, opens_hour, closes_hour, is_active)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [c.name, c.sport, c.hourlyPriceCents, c.opensHour, c.closesHour, c.isActive],
      );
      courtIds.set(c.name, { id: res.rows[0]!.id, price: c.hourlyPriceCents });
    }

    for (const b of bookings) {
      const court = courtIds.get(b.court)!;
      await client.query(
        `INSERT INTO bookings (court_id, user_id, starts_at, ends_at, price_cents, status, cancelled_at)
         SELECT $1, $2, s, s + make_interval(hours => $5), $6, $7,
                CASE WHEN $7 = 'cancelled' THEN now() END
         FROM (
           SELECT (((now() AT TIME ZONE $8)::date + $3::int) + make_interval(hours => $4)) AT TIME ZONE $8 AS s
         ) t`,
        [court.id, userIds.get(b.user), b.dayOffset, b.startHour, b.hours, court.price * b.hours, b.status, config.facilityTimezone],
      );
    }

    await client.query('COMMIT');
    console.log(`Seeded ${users.length} users, ${courts.length} courts, ${bookings.length} bookings`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

seed()
  .then(() => pool.end())
  .catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
