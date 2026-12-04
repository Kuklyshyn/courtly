import { useEffect, useMemo, useState } from 'react';
import { api, errorMessage, type DayReport } from '../api';
import { useMeta } from '../auth';
import { Alert, Spinner, SportPill, StatusBadge } from '../components/ui';
import { addDays, formatDay, formatLongDay, formatPrice, hourRange } from '../format';

type Row = DayReport['bookings'][number];

export function AdminDayPage() {
  const meta = useMeta();
  const [date, setDate] = useState(meta.today);
  const [report, setReport] = useState<DayReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setReport(null);
    setError(null);
    api<DayReport>(`/admin/bookings?date=${date}`)
      .then((r) => current && setReport(r))
      .catch((err) => current && setError(errorMessage(err)));
    return () => {
      current = false; // ignore a slow response for a date the admin already left
    };
  }, [date]);

  // The API returns bookings ordered by court name, then time.
  const groups = useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const b of report?.bookings ?? []) map.set(b.courtName, [...(map.get(b.courtName) ?? []), b]);
    return [...map.entries()];
  }, [report]);

  const active = report?.bookings.filter((b) => b.status === 'active') ?? [];
  const courtHours = active.reduce((sum, b) => sum + b.hours, 0);
  const cancelled = (report?.bookings.length ?? 0) - active.length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Day overview</h1>
          <p className="muted subtitle">
            {formatLongDay(date)}
            {date === meta.today && ' · Today'}
          </p>
        </div>
        <div className="day-controls">
          <button className="btn btn-outline btn-sm" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>‹</button>
          <input
            type="date"
            aria-label="Date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
          <button className="btn btn-outline btn-sm" aria-label="Next day" onClick={() => setDate(addDays(date, 1))}>›</button>
          <button className="btn btn-outline btn-sm" onClick={() => setDate(meta.today)}>Today</button>
        </div>
      </div>

      {error && <Alert title="Could not load bookings">{error}</Alert>}
      {!report && !error && <p className="muted loading-line"><Spinner /> Loading bookings…</p>}

      {report && (
        <>
          <div className="stats">
            <div className="card stat">
              <span>Active bookings</span>
              <strong>{report.activeBookings}</strong>
              <span className="muted small">
                {courtHours === 0 ? 'No court hours booked' : `${courtHours} court hour${courtHours === 1 ? '' : 's'} booked`}
              </span>
            </div>
            <div className="card stat">
              <span>Expected revenue</span>
              <strong>{formatPrice(report.totalRevenueCents)}</strong>
              <span className="muted small">
                {cancelled > 0 ? `${cancelled} cancelled not counted` : 'Cancelled bookings are not counted'}
              </span>
            </div>
          </div>

          {groups.length === 0 ? (
            <div className="empty">
              <strong>No bookings on {formatDay(date)}</strong>
              <p className="muted">Bookings for this day will appear here, grouped by court.</p>
            </div>
          ) : (
            groups.map(([courtName, rows]) => {
              const activeRows = rows.filter((r) => r.status === 'active');
              return (
                <section className="card court-group" key={courtName}>
                  <header className="court-group-head">
                    <span>
                      <strong>{courtName}</strong> <SportPill sport={rows[0]!.courtSport} />
                    </span>
                    <span className="muted small">
                      {activeRows.length} active · {formatPrice(activeRows.reduce((s, r) => s + r.priceCents, 0))}
                    </span>
                  </header>
                  <ul className="list">
                    {rows.map((b) => (
                      <li key={b.id} className={`day-row${b.status === 'cancelled' ? ' muted-row' : ''}`}>
                        <strong className="day-time">{hourRange(b.startHour, b.hours)}</strong>
                        <div className="booking-main">
                          <div>{b.userName}</div>
                          <div className="muted small">{b.userEmail}</div>
                        </div>
                        <span className={`price${b.status === 'cancelled' ? ' struck' : ''}`}>{formatPrice(b.priceCents)}</span>
                        <StatusBadge status={b.status} />
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })
          )}
        </>
      )}
    </>
  );
}
