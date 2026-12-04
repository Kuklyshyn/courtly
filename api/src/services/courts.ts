import { pool, isPgError, PG_CHECK_VIOLATION } from '../db/pool';
import { badRequest, notFound } from '../errors';
import type { CreateCourtInput, UpdateCourtInput } from '../validation';

export interface Court {
  id: number;
  name: string;
  sport: string;
  hourlyPriceCents: number;
  opensHour: number;
  closesHour: number;
  isActive: boolean;
}

const COURT_COLUMNS = `
  id, name, sport,
  hourly_price_cents AS "hourlyPriceCents",
  opens_hour AS "opensHour",
  closes_hour AS "closesHour",
  is_active AS "isActive"`;

export async function listCourts(includeInactive: boolean): Promise<Court[]> {
  const { rows } = await pool.query<Court>(
    `SELECT ${COURT_COLUMNS} FROM courts
     WHERE is_active OR $1
     ORDER BY is_active DESC, name`,
    [includeInactive],
  );
  return rows;
}

export async function findCourt(id: number): Promise<Court | undefined> {
  const { rows } = await pool.query<Court>(`SELECT ${COURT_COLUMNS} FROM courts WHERE id = $1`, [id]);
  return rows[0];
}

export async function getCourt(id: number): Promise<Court> {
  const court = await findCourt(id);
  if (!court) throw notFound('COURT_NOT_FOUND', 'Court not found.');
  return court;
}

export async function createCourt(input: CreateCourtInput): Promise<Court> {
  const { rows } = await pool.query<Court>(
    `INSERT INTO courts (name, sport, hourly_price_cents, opens_hour, closes_hour, is_active)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING ${COURT_COLUMNS}`,
    [input.name, input.sport, input.hourlyPriceCents, input.opensHour, input.closesHour, input.isActive],
  );
  return rows[0]!;
}

// Deactivating is just isActive = false. Courts are never deleted, so their booking history stays.
// Existing bookings are kept as they are; the court only stops taking new ones.
export async function updateCourt(id: number, patch: UpdateCourtInput): Promise<Court> {
  try {
    const { rows } = await pool.query<Court>(
      `UPDATE courts SET
         name               = COALESCE($2, name),
         sport              = COALESCE($3, sport),
         hourly_price_cents = COALESCE($4, hourly_price_cents),
         opens_hour         = COALESCE($5, opens_hour),
         closes_hour        = COALESCE($6, closes_hour),
         is_active          = COALESCE($7, is_active),
         updated_at         = now()
       WHERE id = $1
       RETURNING ${COURT_COLUMNS}`,
      [
        id,
        patch.name ?? null,
        patch.sport ?? null,
        patch.hourlyPriceCents ?? null,
        patch.opensHour ?? null,
        patch.closesHour ?? null,
        patch.isActive ?? null,
      ],
    );
    if (!rows[0]) throw notFound('COURT_NOT_FOUND', 'Court not found.');
    return rows[0];
  } catch (err) {
    // closes_hour > opens_hour is a table CHECK, so it also covers a patch that changes only one of them.
    if (isPgError(err, PG_CHECK_VIOLATION)) {
      throw badRequest('INVALID_OPENING_HOURS', 'Closing hour must be after opening hour.');
    }
    throw err;
  }
}
