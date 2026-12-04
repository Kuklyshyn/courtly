import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage, type Booking } from '../api';
import { Alert, Dialog, Spinner, SportPill, StatusBadge, Toast } from '../components/ui';
import { capitalize, formatDay, formatPrice, hourRange } from '../format';

const CANCEL_WINDOW_MS = 2 * 60 * 60 * 1000;

interface Lists {
  upcoming: Booking[];
  past: Booking[];
}

// The server has the final say on the 2-hour rule; this only decides whether to offer the button.
const canCancel = (b: Booking) => b.status === 'active' && new Date(b.startsAt).getTime() - Date.now() >= CANCEL_WINDOW_MS;

export function MyBookingsPage() {
  const [lists, setLists] = useState<Lists | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toCancel, setToCancel] = useState<Booking | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const closeToast = useCallback(() => setToast(null), []);
  const closeDialog = useCallback(() => {
    setToCancel(null);
    setCancelError(null);
  }, []);

  const load = useCallback(async () => {
    try {
      setLists(await api<Lists>('/bookings/mine'));
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const confirmCancel = async () => {
    if (!toCancel) return;
    setCancelling(true);
    setCancelError(null);
    try {
      await api(`/bookings/${toCancel.id}/cancel`, { method: 'POST' });
      setToCancel(null);
      setToast('Booking cancelled. The slot is free again.');
      await load();
    } catch (err) {
      setCancelError(errorMessage(err));
      await load();
    } finally {
      setCancelling(false);
    }
  };

  if (loadError) return <Alert title="Could not load your bookings">{loadError}</Alert>;
  if (!lists) return <p className="muted loading-line"><Spinner /> Loading your bookings…</p>;

  return (
    <>
      <h1>My bookings</h1>
      <p className="muted subtitle">You can cancel up to 2 hours before a booking starts.</p>

      <BookingSection
        title="Upcoming"
        bookings={lists.upcoming}
        empty={
          <>
            <strong>No upcoming bookings</strong>
            <p className="muted">
              <Link to="/book">Book a court</Link> and it will show up here.
            </p>
          </>
        }
        onCancel={setToCancel}
      />
      <BookingSection
        title="Past"
        bookings={lists.past}
        empty={<strong>No past bookings yet</strong>}
      />

      {toCancel && (
        <Dialog title="Cancel this booking?" onClose={closeDialog}>
          <div className="dialog-summary">
            <strong>{toCancel.courtName} · {capitalize(toCancel.courtSport)}</strong>
            <div>
              {formatDay(toCancel.date)} · {hourRange(toCancel.startHour, toCancel.hours)} · {formatPrice(toCancel.priceCents)}
            </div>
          </div>
          {cancelError && <Alert title={cancelError} />}
          <p>The time slot becomes available to other players. This can't be undone.</p>
          <div className="dialog-actions">
            <button className="btn btn-outline" onClick={closeDialog}>Keep booking</button>
            <button className="btn btn-danger" onClick={confirmCancel} disabled={cancelling || !!cancelError}>
              {cancelling ? 'Cancelling…' : 'Cancel booking'}
            </button>
          </div>
        </Dialog>
      )}
      {toast && <Toast message={toast} onClose={closeToast} />}
    </>
  );
}

function BookingSection({
  title,
  bookings,
  empty,
  onCancel,
}: {
  title: string;
  bookings: Booking[];
  empty: React.ReactNode;
  onCancel?: (b: Booking) => void;
}) {
  return (
    <section className="section">
      <h2 className="section-title">
        {title} <span className="muted count">{bookings.length}</span>
      </h2>
      {bookings.length === 0 ? (
        <div className="empty">{empty}</div>
      ) : (
        <ul className="list card">
          {bookings.map((b) => {
            const cancelled = b.status === 'cancelled';
            const allowed = canCancel(b);
            return (
              <li key={b.id} className={`booking-row${cancelled ? ' muted-row' : ''}`}>
                <div className="booking-main">
                  <strong>{b.courtName}</strong> <SportPill sport={b.courtSport} />
                  <div className="muted small">
                    {formatDay(b.date)} · {hourRange(b.startHour, b.hours)}
                  </div>
                </div>
                <span className={`price${cancelled ? ' struck' : ''}`}>{formatPrice(b.priceCents)}</span>
                <StatusBadge status={b.status} />
                <div className="row-action">
                  {onCancel && !cancelled && (
                    <>
                      <button className="btn btn-outline-danger btn-sm" disabled={!allowed} onClick={() => onCancel(b)}>
                        Cancel
                      </button>
                      {!allowed && <span className="muted tiny">Can't cancel less than 2 hours before start</span>}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
