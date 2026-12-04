-- btree_gist lets a GiST exclusion constraint mix "=" on an integer column
-- with "&&" (overlaps) on a time range.
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('user', 'admin')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE courts (
  id                 SERIAL PRIMARY KEY,
  name               TEXT NOT NULL,
  sport              TEXT NOT NULL,
  hourly_price_cents INTEGER NOT NULL CHECK (hourly_price_cents >= 0),
  -- Whole hours in the facility's local time zone: 8 and 23 mean 08:00-23:00.
  opens_hour         SMALLINT NOT NULL CHECK (opens_hour BETWEEN 0 AND 23),
  closes_hour        SMALLINT NOT NULL CHECK (closes_hour BETWEEN 1 AND 24),
  is_active          BOOLEAN NOT NULL DEFAULT TRUE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (closes_hour > opens_hour)
);

CREATE TABLE bookings (
  id           SERIAL PRIMARY KEY,
  court_id     INTEGER NOT NULL REFERENCES courts (id),
  user_id      INTEGER NOT NULL REFERENCES users (id),
  starts_at    TIMESTAMPTZ NOT NULL,
  ends_at      TIMESTAMPTZ NOT NULL,
  -- Price is copied at booking time, so later price changes do not rewrite history or revenue.
  price_cents  INTEGER NOT NULL CHECK (price_cents >= 0),
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelled_at TIMESTAMPTZ,
  CHECK (ends_at - starts_at IN (INTERVAL '1 hour', INTERVAL '2 hours')),
  -- No two active bookings of the same court may overlap in time.
  -- The database enforces this, so it also holds when two requests arrive at the same instant.
  CONSTRAINT bookings_no_overlap EXCLUDE USING gist (
    court_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  ) WHERE (status = 'active')
);

CREATE INDEX bookings_user_starts_idx ON bookings (user_id, starts_at);
CREATE INDEX bookings_starts_idx ON bookings (starts_at);
