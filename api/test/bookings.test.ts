import assert from 'node:assert/strict';
import { pool } from '../src/db/pool';
import { auth, createCourt, createUser, facilityDate, startServer } from './helpers';

describe('Creating bookings', () => {
  const server = startServer();
  after(() => server.close());

  it('books a free 1-hour slot and stores the price at booking time', async () => {
    const user = await createUser();
    const court = await createCourt({ hourlyPriceCents: 2400 });
    const date = await facilityDate(1);

    const res = await server
      .api()
      .post('/api/bookings')
      .set(auth(user.token))
      .send({ courtId: court.id, date, startHour: 10, hours: 1 });

    assert.equal(res.status, 201);
    assert.equal(res.body.booking.date, date);
    assert.equal(res.body.booking.startHour, 10);
    assert.equal(res.body.booking.hours, 1);
    assert.equal(res.body.booking.priceCents, 2400);
    assert.equal(res.body.booking.status, 'active');
  });

  describe('double booking', () => {
    it('rejects a booking that overlaps an existing one', async () => {
      const [alice, bob] = [await createUser(), await createUser()];
      const court = await createCourt();
      const date = await facilityDate(1);

      const first = await server
        .api()
        .post('/api/bookings')
        .set(auth(alice.token))
        .send({ courtId: court.id, date, startHour: 10, hours: 2 });
      assert.equal(first.status, 201);

      // 11:00-12:00 overlaps the second hour of 10:00-12:00.
      const second = await server
        .api()
        .post('/api/bookings')
        .set(auth(bob.token))
        .send({ courtId: court.id, date, startHour: 11, hours: 1 });
      assert.equal(second.status, 409);
      assert.equal(second.body.error.code, 'SLOT_TAKEN');
    });

    it('allows back-to-back bookings (12:00 starts exactly when 10:00-12:00 ends)', async () => {
      const user = await createUser();
      const court = await createCourt();
      const date = await facilityDate(1);
      const book = (startHour: number, hours: number) =>
        server.api().post('/api/bookings').set(auth(user.token)).send({ courtId: court.id, date, startHour, hours });

      assert.equal((await book(10, 2)).status, 201);
      assert.equal((await book(12, 1)).status, 201);
    });

    it('lets exactly one of many simultaneous requests for the same slot win', async () => {
      const court = await createCourt();
      const date = await facilityDate(1);
      const users = await Promise.all(Array.from({ length: 10 }, () => createUser()));

      // All requests are sent at once; nothing in the API serialises them.
      const results = await Promise.all(
        users.map((u) =>
          server
            .api()
            .post('/api/bookings')
            .set(auth(u.token))
            .send({ courtId: court.id, date, startHour: 18, hours: 1 }),
        ),
      );

      const statuses = results.map((r) => r.status).sort();
      assert.deepEqual(statuses, [201, ...Array(9).fill(409)]);

      const { rows } = await pool.query(
        "SELECT count(*)::int AS n FROM bookings WHERE court_id = $1 AND status = 'active'",
        [court.id],
      );
      assert.equal(rows[0].n, 1);
    });

    it('is enforced by the database itself, not only by the API', async () => {
      const user = await createUser();
      const court = await createCourt();
      await pool.query(
        `INSERT INTO bookings (court_id, user_id, starts_at, ends_at, price_cents)
         VALUES ($1, $2, now() + interval '1 day', now() + interval '1 day 2 hours', 0)`,
        [court.id, user.id],
      );
      await assert.rejects(
        pool.query(
          `INSERT INTO bookings (court_id, user_id, starts_at, ends_at, price_cents)
           VALUES ($1, $2, now() + interval '1 day 1 hour', now() + interval '1 day 2 hours', 0)`,
          [court.id, user.id],
        ),
        (err: { code?: string }) => err.code === '23P01',
      );
    });

    it('frees the slot again after a cancellation', async () => {
      const [alice, bob] = [await createUser(), await createUser()];
      const court = await createCourt();
      const date = await facilityDate(2);

      const first = await server
        .api()
        .post('/api/bookings')
        .set(auth(alice.token))
        .send({ courtId: court.id, date, startHour: 9, hours: 1 });
      await server.api().post(`/api/bookings/${first.body.booking.id}/cancel`).set(auth(alice.token));

      const again = await server
        .api()
        .post('/api/bookings')
        .set(auth(bob.token))
        .send({ courtId: court.id, date, startHour: 9, hours: 1 });
      assert.equal(again.status, 201);
    });
  });

  describe('opening hours', () => {
    const cases = [
      { name: 'starts before opening', startHour: 7, hours: 1, ok: false },
      { name: 'starts at opening', startHour: 8, hours: 1, ok: true },
      { name: 'is the last hour before closing', startHour: 21, hours: 1, ok: true },
      { name: 'lasts 2 hours and ends exactly at closing', startHour: 20, hours: 2, ok: true },
      { name: 'lasts 2 hours and runs past closing', startHour: 21, hours: 2, ok: false },
      { name: 'starts at closing', startHour: 22, hours: 1, ok: false },
    ];

    for (const c of cases) {
      it(`${c.ok ? 'accepts' : 'rejects'} a booking that ${c.name} (court open 08:00-22:00)`, async () => {
        const user = await createUser();
        const court = await createCourt({ opensHour: 8, closesHour: 22 });
        const res = await server
          .api()
          .post('/api/bookings')
          .set(auth(user.token))
          .send({ courtId: court.id, date: await facilityDate(1), startHour: c.startHour, hours: c.hours });

        if (c.ok) {
          assert.equal(res.status, 201);
        } else {
          assert.equal(res.status, 400);
          assert.equal(res.body.error.code, 'OUTSIDE_OPENING_HOURS');
        }
      });
    }
  });

  it('rejects a booking in the past', async () => {
    const user = await createUser();
    const court = await createCourt();
    const res = await server
      .api()
      .post('/api/bookings')
      .set(auth(user.token))
      .send({ courtId: court.id, date: await facilityDate(-1), startHour: 10, hours: 1 });

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'BOOKING_IN_PAST');
  });

  describe('booking window (today + 13 days)', () => {
    const book = async (daysAhead: number) => {
      const user = await createUser();
      const court = await createCourt();
      return server
        .api()
        .post('/api/bookings')
        .set(auth(user.token))
        .send({ courtId: court.id, date: await facilityDate(daysAhead), startHour: 10, hours: 1 });
    };

    it('accepts a booking on the last day of the window', async () => {
      assert.equal((await book(13)).status, 201);
    });

    it('rejects a booking one day past the window', async () => {
      const res = await book(14);
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'BOOKING_TOO_FAR_AHEAD');
    });
  });

  it('rejects bookings longer than 2 hours', async () => {
    const user = await createUser();
    const court = await createCourt();
    const res = await server
      .api()
      .post('/api/bookings')
      .set(auth(user.token))
      .send({ courtId: court.id, date: await facilityDate(1), startHour: 10, hours: 3 });

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  });

  it('rejects bookings on an inactive court', async () => {
    const user = await createUser();
    const court = await createCourt({ isActive: false });
    const res = await server
      .api()
      .post('/api/bookings')
      .set(auth(user.token))
      .send({ courtId: court.id, date: await facilityDate(1), startHour: 10, hours: 1 });

    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'COURT_INACTIVE');
  });
});
