import { Router } from 'express';
import { config } from './config';
import { currentUser, login, requireAdmin, requireAuth } from './auth';
import * as bookings from './services/bookings';
import * as courts from './services/courts';
import {
  createBookingBody,
  createCourtBody,
  dateQuery,
  idParam,
  loginBody,
  updateCourtBody,
} from './validation';

export const router = Router();

// --- Facility info (public): name, time zone and today's date there, so the UI uses the same calendar as the API ---
router.get('/meta', (_req, res) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: config.facilityTimezone }).format(new Date());
  res.json({ facilityName: config.facilityName, timezone: config.facilityTimezone, today });
});

// --- Auth ---
router.post('/auth/login', async (req, res) => {
  const { email, password } = loginBody.parse(req.body);
  res.json(await login(email, password));
});

router.get('/auth/me', requireAuth, (req, res) => {
  res.json({ user: currentUser(req) });
});

// --- Courts ---
// Users see active courts. Admins can ask for inactive ones too (?includeInactive=true).
router.get('/courts', requireAuth, async (req, res) => {
  const includeInactive = currentUser(req).role === 'admin' && req.query.includeInactive === 'true';
  res.json({ courts: await courts.listCourts(includeInactive) });
});

router.get('/courts/:id/availability', requireAuth, async (req, res) => {
  const id = idParam.parse(req.params.id);
  const { date } = dateQuery.parse(req.query);
  res.json(await bookings.getAvailability(id, date));
});

router.post('/courts', requireAuth, requireAdmin, async (req, res) => {
  const court = await courts.createCourt(createCourtBody.parse(req.body));
  res.status(201).json({ court });
});

router.patch('/courts/:id', requireAuth, requireAdmin, async (req, res) => {
  const id = idParam.parse(req.params.id);
  res.json({ court: await courts.updateCourt(id, updateCourtBody.parse(req.body)) });
});

// --- Bookings (the logged-in user's own) ---
router.post('/bookings', requireAuth, async (req, res) => {
  const booking = await bookings.createBooking(currentUser(req).id, createBookingBody.parse(req.body));
  res.status(201).json({ booking });
});

router.get('/bookings/mine', requireAuth, async (req, res) => {
  res.json(await bookings.listUserBookings(currentUser(req).id));
});

// Cancelling is a state change, not a delete: the row stays for history and the admin view.
router.post('/bookings/:id/cancel', requireAuth, async (req, res) => {
  const id = idParam.parse(req.params.id);
  res.json({ booking: await bookings.cancelBooking(currentUser(req).id, id) });
});

// --- Admin ---
router.get('/admin/bookings', requireAuth, requireAdmin, async (req, res) => {
  const { date } = dateQuery.parse(req.query);
  res.json(await bookings.getDayReport(date));
});
