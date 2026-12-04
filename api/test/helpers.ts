import http from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { createApp } from '../src/app';
import { signToken, type AuthUser, type Role } from '../src/auth';
import { config } from '../src/config';
import { pool } from '../src/db/pool';

// One real HTTP server per test file, so parallel requests really run in parallel.
export function startServer(): { api: () => request.Agent; close: () => Promise<void> } {
  const server = http.createServer(createApp()).listen(0);
  const url = () => `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    api: () => request.agent(url()),
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

let userCounter = 0;
export async function createUser(role: Role = 'user'): Promise<AuthUser & { token: string }> {
  userCounter += 1;
  const email = `${role}${userCounter}@test.local`;
  const { rows } = await pool.query<{ id: number }>(
    "INSERT INTO users (email, name, password_hash, role) VALUES ($1, $2, 'not-used', $3) RETURNING id",
    [email, `${role} ${userCounter}`, role],
  );
  const user: AuthUser = { id: rows[0]!.id, role, name: `${role} ${userCounter}`, email };
  return { ...user, token: signToken(user) };
}

export async function createCourt(
  overrides: Partial<{ opensHour: number; closesHour: number; isActive: boolean; hourlyPriceCents: number }> = {},
): Promise<{ id: number; opensHour: number; closesHour: number; hourlyPriceCents: number }> {
  const c = { opensHour: 8, closesHour: 22, isActive: true, hourlyPriceCents: 2000, ...overrides };
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO courts (name, sport, hourly_price_cents, opens_hour, closes_hour, is_active)
     VALUES ('Test court', 'padel', $1, $2, $3, $4) RETURNING id`,
    [c.hourlyPriceCents, c.opensHour, c.closesHour, c.isActive],
  );
  return { id: rows[0]!.id, ...c };
}

// Inserts a booking directly, starting `offset` from now (a Postgres interval such as '3 hours').
// Used to set up times like "starts in 1 hour 59 minutes" without mocking the clock.
export async function insertBookingStartingIn(
  courtId: number,
  userId: number,
  offset: string,
  hours = 1,
): Promise<number> {
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO bookings (court_id, user_id, starts_at, ends_at, price_cents)
     VALUES ($1, $2, now() + $3::interval, now() + $3::interval + make_interval(hours => $4), 1000)
     RETURNING id`,
    [courtId, userId, offset, hours],
  );
  return rows[0]!.id;
}

// A local date at the facility, relative to today (0 = today, 1 = tomorrow, -1 = yesterday).
export async function facilityDate(dayOffset: number): Promise<string> {
  const { rows } = await pool.query<{ d: string }>(
    "SELECT to_char((now() AT TIME ZONE $1)::date + $2::int, 'YYYY-MM-DD') AS d",
    [config.facilityTimezone, dayOffset],
  );
  return rows[0]!.d;
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
