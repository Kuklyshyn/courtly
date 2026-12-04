import assert from 'node:assert/strict';
import { auth, createCourt, createUser, insertBookingStartingIn, startServer } from './helpers';

describe('Cancelling bookings (allowed up to 2 hours before start)', () => {
  const server = startServer();
  after(() => server.close());

  const cancel = (id: number, token: string) => server.api().post(`/api/bookings/${id}/cancel`).set(auth(token));

  it('cancels a booking that starts in 3 hours', async () => {
    const user = await createUser();
    const court = await createCourt();
    const id = await insertBookingStartingIn(court.id, user.id, '3 hours');

    const res = await cancel(id, user.token);
    assert.equal(res.status, 200);
    assert.equal(res.body.booking.status, 'cancelled');
    assert.ok(res.body.booking.cancelledAt);
  });

  it('cancels a booking that starts in just over 2 hours', async () => {
    const user = await createUser();
    const court = await createCourt();
    const id = await insertBookingStartingIn(court.id, user.id, '2 hours 1 minute');

    assert.equal((await cancel(id, user.token)).status, 200);
  });

  it('rejects cancelling a booking that starts in 1 hour 59 minutes', async () => {
    const user = await createUser();
    const court = await createCourt();
    const id = await insertBookingStartingIn(court.id, user.id, '1 hour 59 minutes');

    const res = await cancel(id, user.token);
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'CANCELLATION_WINDOW_CLOSED');
    assert.match(res.body.error.message, /2 hours/);
  });

  it('rejects cancelling a booking that has already started', async () => {
    const user = await createUser();
    const court = await createCourt();
    const id = await insertBookingStartingIn(court.id, user.id, '-30 minutes');

    const res = await cancel(id, user.token);
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'CANCELLATION_WINDOW_CLOSED');
  });

  it("does not let a user cancel someone else's booking", async () => {
    const [owner, other] = [await createUser(), await createUser()];
    const court = await createCourt();
    const id = await insertBookingStartingIn(court.id, owner.id, '1 day');

    const res = await cancel(id, other.token);
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'BOOKING_NOT_FOUND');
  });

  it('reports a booking that is already cancelled', async () => {
    const user = await createUser();
    const court = await createCourt();
    const id = await insertBookingStartingIn(court.id, user.id, '1 day');

    assert.equal((await cancel(id, user.token)).status, 200);
    const again = await cancel(id, user.token);
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, 'ALREADY_CANCELLED');
  });
});
