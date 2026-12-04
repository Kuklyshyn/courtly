import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, errorMessage, type Booking, type Court, type Slot } from '../api';
import { useMeta } from '../auth';
import { Alert, Spinner, SportPill } from '../components/ui';
import { addDays, dayOfMonth, formatDay, formatPrice, hourLabel, hourRange, month, weekday } from '../format';
import { buildTiles, canStartAt } from '../slots';

// Same window as the API (config.bookingWindowDays): today and the next 13 days.
const BOOKING_WINDOW_DAYS = 14;

type BookState =
  | { kind: 'idle' }
  | { kind: 'booking' }
  | { kind: 'done'; booking: Booking }
  | { kind: 'error'; title: string; detail: string };

export function BookPage() {
  const meta = useMeta();
  const [courts, setCourts] = useState<Court[] | null>(null);
  const [courtsError, setCourtsError] = useState<string | null>(null);
  const [courtId, setCourtId] = useState<number | null>(null);
  const [date, setDate] = useState(meta.today);
  const [hours, setHours] = useState<1 | 2>(1);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [start, setStart] = useState<number | null>(null);
  const [state, setState] = useState<BookState>({ kind: 'idle' });

  useEffect(() => {
    api<{ courts: Court[] }>('/courts')
      .then((res) => {
        setCourts(res.courts);
        setCourtId((id) => id ?? res.courts[0]?.id ?? null);
      })
      .catch((err) => setCourtsError(errorMessage(err)));
  }, []);

  const loadSlots = useCallback(async () => {
    if (courtId === null) return;
    setSlots(null);
    setSlotsError(null);
    try {
      const res = await api<{ slots: Slot[] }>(`/courts/${courtId}/availability?date=${date}`);
      setSlots(res.slots);
    } catch (err) {
      setSlotsError(errorMessage(err));
    }
  }, [courtId, date]);

  useEffect(() => {
    setStart(null);
    void loadSlots();
  }, [loadSlots]);

  const court = courts?.find((c) => c.id === courtId) ?? null;
  const tiles = useMemo(() => (slots ? buildTiles(slots, hours, start) : []), [slots, hours, start]);
  const dates = useMemo(
    () => Array.from({ length: BOOKING_WINDOW_DAYS + 1 }, (_, i) => addDays(meta.today, i - 1)),
    [meta.today],
  );

  const changeHours = (h: 1 | 2) => {
    setHours(h);
    // Keep the chosen start only if it still works for the new length.
    if (start !== null && slots && !canStartAt(slots, h, start)) setStart(null);
  };

  const resetForNewBooking = () => {
    setState({ kind: 'idle' });
    setStart(null);
    void loadSlots();
  };

  const book = async () => {
    if (!court || start === null) return;
    setState({ kind: 'booking' });
    try {
      const res = await api<{ booking: Booking }>('/bookings', {
        method: 'POST',
        body: { courtId: court.id, date, startHour: start, hours },
      });
      setState({ kind: 'done', booking: res.booking });
      void api<{ slots: Slot[] }>(`/courts/${court.id}/availability?date=${date}`).then((r) => setSlots(r.slots));
    } catch (err) {
      const message = errorMessage(err);
      const refresh = err instanceof ApiError && ['SLOT_TAKEN', 'BOOKING_IN_PAST'].includes(err.code);
      setState({
        kind: 'error',
        title: message,
        detail: refresh ? 'The grid has been refreshed. Pick another slot.' : 'Please try again.',
      });
      if (refresh) {
        setStart(null);
        void loadSlots();
      }
    }
  };

  if (courtsError) return <Alert title="Could not load courts">{courtsError}</Alert>;
  if (!courts) return <p className="muted loading-line"><Spinner /> Loading courts…</p>;
  if (courts.length === 0) {
    return (
      <div className="empty">
        <strong>No courts are open for booking</strong>
        <p className="muted">Please check again later.</p>
      </div>
    );
  }

  const lastStart = court ? court.closesHour - hours : 0;
  const totalCents = court && start !== null ? court.hourlyPriceCents * hours : null;

  return (
    <>
      <h1>Book a court</h1>
      <p className="muted subtitle">{meta.facilityName} · all times are local time</p>

      <div className="book-layout">
        <div className="book-steps">
          <section aria-labelledby="step-court">
            <h2 className="step" id="step-court">
              <span className="step-num">1</span> Court
            </h2>
            <div className="court-grid" role="radiogroup" aria-labelledby="step-court">
              {courts.map((c) => (
                <button
                  key={c.id}
                  role="radio"
                  aria-checked={c.id === courtId}
                  className={`court-card${c.id === courtId ? ' selected' : ''}`}
                  onClick={() => {
                    setCourtId(c.id);
                    setState({ kind: 'idle' });
                  }}
                >
                  <span className="court-card-head">
                    <strong>{c.name}</strong>
                    {c.id === courtId && <span className="check" aria-hidden="true">✓</span>}
                  </span>
                  <SportPill sport={c.sport} />
                  <span>
                    <strong>{formatPrice(c.hourlyPriceCents)}</strong> / hour
                  </span>
                  <span className="muted">{hourRange(c.opensHour, c.closesHour - c.opensHour)}</span>
                </button>
              ))}
            </div>
          </section>

          <section aria-labelledby="step-date">
            <h2 className="step" id="step-date">
              <span className="step-num">2</span> Date
            </h2>
            <div className="date-strip" role="radiogroup" aria-labelledby="step-date">
              {dates.map((d) => {
                const past = d < meta.today;
                return (
                  <button
                    key={d}
                    role="radio"
                    aria-checked={d === date}
                    aria-label={formatDay(d)}
                    disabled={past}
                    className={`date-chip${d === date ? ' selected' : ''}`}
                    onClick={() => {
                      setDate(d);
                      setState({ kind: 'idle' });
                    }}
                  >
                    <span>{d === meta.today ? 'Today' : weekday(d)}</span>
                    <strong>{dayOfMonth(d)}</strong>
                    <span>{month(d)}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section aria-labelledby="step-time">
            <div className="step-row">
              <h2 className="step" id="step-time">
                <span className="step-num">3</span> Time
              </h2>
              <div className="segmented" role="radiogroup" aria-label="Booking length">
                {([1, 2] as const).map((h) => (
                  <button key={h} role="radio" aria-checked={hours === h} onClick={() => changeHours(h)}>
                    {h} hour{h === 2 ? 's' : ''}
                  </button>
                ))}
              </div>
            </div>

            <ul className="legend" aria-label="Legend">
              <li><span className="swatch free" /> Free</li>
              <li><span className="swatch selected" /> Selected</li>
              <li><span className="swatch taken" /> Taken</li>
              <li><span className="swatch past" /> Past</li>
              {hours === 2 && <li><span className="swatch one-hour-only" /> 1 h only (next hour not free)</li>}
            </ul>

            {slotsError && <Alert title="Could not load available times">{slotsError}</Alert>}
            {!slots && !slotsError && (
              <>
                <p className="muted loading-line"><Spinner /> Loading available times…</p>
                <div className="slot-grid">
                  {Array.from({ length: 10 }, (_, i) => <span key={i} className="tile skeleton" />)}
                </div>
              </>
            )}
            {slots && (
              <div className="slot-grid">
                {tiles.map((t) => (
                  <button
                    key={t.startHour}
                    className={`tile tile-${t.state}`}
                    disabled={!t.canStart || state.kind === 'booking'}
                    aria-pressed={t.state === 'selected'}
                    aria-label={`${hourLabel(t.startHour)}, ${t.label.replace('✓ ', '').replace('+ ', '')}`}
                    onClick={() => {
                      setStart(t.startHour);
                      setState({ kind: 'idle' });
                    }}
                  >
                    <strong>{hourLabel(t.startHour)}</strong>
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            )}
            {court && (
              <p className="muted small">
                {court.name} is open {hourRange(court.opensHour, court.closesHour - court.opensHour)}. Last {hours}-hour
                start: {hourLabel(lastStart)}.
              </p>
            )}
          </section>
        </div>

        <aside className="card summary" aria-live="polite">
          {state.kind === 'done' ? (
            <>
              <div className="confirmed">
                <span className="confirmed-icon" aria-hidden="true">✓</span>
                <div>
                  <strong>Booking confirmed</strong>
                  <p className="muted small">See you on court.</p>
                </div>
              </div>
              <div className="confirmed-box">
                <strong>{state.booking.courtName}</strong>
                <div>{formatDay(state.booking.date)} · {hourRange(state.booking.startHour, state.booking.hours)}</div>
                <div>
                  {state.booking.hours} hour{state.booking.hours === 2 ? 's' : ''} · {formatPrice(state.booking.priceCents)}
                </div>
              </div>
              <Link to="/bookings" className="btn btn-primary btn-block">View my bookings</Link>
              <button className="btn btn-outline btn-block" onClick={resetForNewBooking}>Book another time</button>
            </>
          ) : (
            <>
              <h2>Your booking</h2>
              {state.kind === 'error' && <Alert title={state.title}>{state.detail}</Alert>}
              <dl className="summary-list">
                <div><dt>Court</dt><dd>{court?.name ?? '—'}</dd></div>
                <div><dt>Date</dt><dd>{formatDay(date)}</dd></div>
                <div><dt>Time</dt><dd>{start !== null ? hourRange(start, hours) : 'Not chosen yet'}</dd></div>
                <div><dt>Length</dt><dd>{hours} hour{hours === 2 ? 's' : ''}</dd></div>
              </dl>
              <div className="summary-total">
                <div>
                  <strong>Total</strong>
                  {court && <div className="muted small">{formatPrice(court.hourlyPriceCents)} per hour</div>}
                </div>
                <span className="total">{totalCents !== null ? formatPrice(totalCents) : '—'}</span>
              </div>
              <button
                className="btn btn-primary btn-block"
                disabled={start === null || state.kind === 'booking'}
                onClick={book}
              >
                {state.kind === 'booking' ? (
                  <><Spinner /> Booking…</>
                ) : totalCents !== null ? (
                  `Book ${formatPrice(totalCents)}`
                ) : (
                  'Pick a start time to book'
                )}
              </button>
              <p className="muted small">Free cancellation up to 2 hours before start.</p>
            </>
          )}
        </aside>
      </div>
    </>
  );
}
