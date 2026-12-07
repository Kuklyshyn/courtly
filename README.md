# Courtly

Court booking app for a sports facility: players book 1–2 hour slots, admins manage courts and see the day's bookings.

## How to run

Requirements: Docker with Docker Compose.

```bash
git clone https://github.com/Kuklyshyn/courtly.git
cd courtly
docker compose up
```

The first start builds the images. On start the API runs migrations and seeds demo data (only into an empty database).

| What | URL |
| --- | --- |
| Web app | http://localhost:8080 |
| API | http://localhost:4000 (health check: `/health`) |
| PostgreSQL from the host | `localhost:5433`, user / password / database: `courtly` |

Demo accounts (password `demo123` for all):

| Email | Role |
| --- | --- |
| admin@courtly.test | Admin |
| alice@courtly.test | User |
| bob@courtly.test | User |

Seed data: 4 courts (one inactive) and 7 bookings relative to today, so there are upcoming, past and cancelled ones.

Tests:

```bash
# Backend, against a separate courtly_test database
docker compose --profile test run --rm api-test

# Frontend
cd web && npm install && npm test
```

Reset the database to seed data: `docker compose down -v`, then `docker compose up`.

After pulling new code, rebuild the images with `docker compose up --build`.

The facility time zone is set by `FACILITY_TIMEZONE` in `docker-compose.yml` (default `Europe/Lisbon`).

## Stack choices

### Frontend: React + Vite

Basically, we don't need Next.js at this point, because there was no requirement for server-side rendering. With Next.js the build would also be bigger. The trade-off is that we write the routing ourselves (react-router), while in Next.js it is more convenient because routes come from the folder structure. We also don't get SEO support, but there was no requirement for that either.

### Backend: Express

NestJS is more structured and has stricter requirements for how code is organised, but this is simple logic that is faster and more convenient to describe in Express.

### Database: PostgreSQL, no ORM

PostgreSQL, because it has exclusion constraints. No ORM, because everything is visible in the SQL. The data is relational: users, courts, bookings and the relations between them. Mongo gives no advantage here.

## Preventing double bookings

In my opinion, the best option is a mechanism on the database side.

- `bookings_no_overlap` in `api/migrations/001_init.sql`: same `court_id` plus overlapping `tstzrange` time ranges, only for `status = 'active'`.
- The range is `[)`: the end is not included, so back-to-back bookings (10–12 and 12–13) are allowed.
- The second INSERT fails with Postgres error `23P01`, the API turns it into `409 SLOT_TAKEN`, and the UI refreshes the grid.

Test: 10 simultaneous requests give one 201 and nine 409. Without the constraint the same test gives 10 bookings.

A check in code has a race between the SELECT and the INSERT.

## Other business rules

The price is copied into the booking. Roles are checked on the API.

## What I would do next

- Store the token in an httpOnly cookie.
- Add per-user limits, based on the user ID.
- Tests for daylight saving time changes.
- End-to-end tests.
