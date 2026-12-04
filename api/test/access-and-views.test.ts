import assert from 'node:assert/strict';
import { auth, createCourt, createUser, facilityDate, insertBookingStartingIn, startServer } from './helpers';

describe('Roles are enforced on the API', () => {
  const server = startServer();
  after(() => server.close());

  const newCourt = { name: 'Padel 3', sport: 'padel', hourlyPriceCents: 2000, opensHour: 8, closesHour: 22 };

  it('rejects requests without a token', async () => {
    const res = await server.api().get('/api/courts');
    assert.equal(res.status, 401);
  });

  it('does not let a regular user create or edit courts', async () => {
    const user = await createUser('user');
    const court = await createCourt();

    assert.equal((await server.api().post('/api/courts').set(auth(user.token)).send(newCourt)).status, 403);
    assert.equal(
      (await server.api().patch(`/api/courts/${court.id}`).set(auth(user.token)).send({ isActive: false })).status,
      403,
    );
  });

  it('does not let a regular user see the admin day view', async () => {
    const user = await createUser('user');
    const res = await server.api().get(`/api/admin/bookings?date=${await facilityDate(0)}`).set(auth(user.token));
    assert.equal(res.status, 403);
  });

  it('lets an admin create a court and rejects closing before opening', async () => {
    const admin = await createUser('admin');
    const created = await server.api().post('/api/courts').set(auth(admin.token)).send(newCourt);
    assert.equal(created.status, 201);
    assert.equal(created.body.court.isActive, true);

    const bad = await server
      .api()
      .patch(`/api/courts/${created.body.court.id}`)
      .set(auth(admin.token))
      .send({ closesHour: 6 });
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error.code, 'INVALID_OPENING_HOURS');
  });

  it('keeps booking history when a court is deactivated', async () => {
    const [admin, user] = [await createUser('admin'), await createUser()];
    const court = await createCourt();
    await insertBookingStartingIn(court.id, user.id, '-3 days');

    const res = await server.api().patch(`/api/courts/${court.id}`).set(auth(admin.token)).send({ isActive: false });
    assert.equal(res.status, 200);
    assert.equal(res.body.court.isActive, false);

    const mine = await server.api().get('/api/bookings/mine').set(auth(user.token));
    assert.equal(mine.body.past.length, 1);

    // Users no longer see the court; admins can still list it.
    const forUser = await server.api().get('/api/courts').set(auth(user.token));
    assert.equal(forUser.body.courts.length, 0);
    const forAdmin = await server.api().get('/api/courts?includeInactive=true').set(auth(admin.token));
    assert.equal(forAdmin.body.courts.length, 1);
  });
});

describe('Availability and admin day view', () => {
  const server = startServer();
  after(() => server.close());

  it('returns one slot per opening hour and marks booked ones as taken', async () => {
    const user = await createUser();
    const court = await createCourt({ opensHour: 9, closesHour: 13 });
    const date = await facilityDate(1);
    await server
      .api()
      .post('/api/bookings')
      .set(auth(user.token))
      .send({ courtId: court.id, date, startHour: 10, hours: 2 });

    const res = await server.api().get(`/api/courts/${court.id}/availability?date=${date}`).set(auth(user.token));
    assert.equal(res.status, 200);
    assert.deepEqual(
      res.body.slots.map((s: { startHour: number; status: string }) => [s.startHour, s.status]),
      [
        [9, 'available'],
        [10, 'taken'],
        [11, 'taken'],
        [12, 'available'],
      ],
    );
  });

  it('marks slots of a past day as past', async () => {
    const user = await createUser();
    const court = await createCourt({ opensHour: 9, closesHour: 11 });
    const res = await server
      .api()
      .get(`/api/courts/${court.id}/availability?date=${await facilityDate(-1)}`)
      .set(auth(user.token));
    assert.ok(res.body.slots.every((s: { status: string }) => s.status === 'past'));
  });

  it('rejects an invalid date', async () => {
    const user = await createUser();
    const court = await createCourt();
    const res = await server.api().get(`/api/courts/${court.id}/availability?date=2026-02-31`).set(auth(user.token));
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  });

  it('shows all bookings of a day and counts revenue from active ones only', async () => {
    const [admin, alice, bob] = [await createUser('admin'), await createUser(), await createUser()];
    const padel = await createCourt({ hourlyPriceCents: 2400 });
    const tennis = await createCourt({ hourlyPriceCents: 1800 });
    const date = await facilityDate(1);
    const book = (token: string, courtId: number, startHour: number, hours: number) =>
      server.api().post('/api/bookings').set(auth(token)).send({ courtId, date, startHour, hours });

    await book(alice.token, padel.id, 10, 2); // 48.00
    await book(bob.token, tennis.id, 10, 1); // 18.00
    const cancelled = await book(bob.token, tennis.id, 15, 1);
    await server.api().post(`/api/bookings/${cancelled.body.booking.id}/cancel`).set(auth(bob.token));
    await book(alice.token, padel.id, 10, 1).then((r) => assert.equal(r.status, 409));

    const res = await server.api().get(`/api/admin/bookings?date=${date}`).set(auth(admin.token));
    assert.equal(res.status, 200);
    assert.equal(res.body.bookings.length, 3);
    assert.equal(res.body.activeBookings, 2);
    assert.equal(res.body.totalRevenueCents, 4800 + 1800);
  });
});
