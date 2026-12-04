import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage, type Court } from '../api';
import { Alert, Dialog, Spinner, SportPill, StatusBadge, Toast } from '../components/ui';
import { capitalize, formatPrice, hourLabel, hourRange } from '../format';

const SPORTS = ['padel', 'tennis', 'squash', 'badminton', 'pickleball'];

interface FormValues {
  name: string;
  sport: string;
  price: string;
  opensHour: number;
  closesHour: number;
  isActive: boolean;
}

const emptyForm: FormValues = { name: '', sport: 'padel', price: '20', opensHour: 8, closesHour: 22, isActive: true };

export function AdminCourtsPage() {
  const [courts, setCourts] = useState<Court[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Court | 'new' | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const closeToast = useCallback(() => setToast(null), []);
  const closeForm = useCallback(() => setEditing(null), []);

  const load = useCallback(async () => {
    try {
      const res = await api<{ courts: Court[] }>('/courts?includeInactive=true');
      setCourts(res.courts);
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleActive = async (court: Court) => {
    setActionError(null);
    try {
      await api(`/courts/${court.id}`, { method: 'PATCH', body: { isActive: !court.isActive } });
      setToast(court.isActive ? `${court.name} deactivated. Booking history is kept.` : `${court.name} is open for bookings again.`);
      await load();
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const onSaved = async (court: Court, isNew: boolean) => {
    setEditing(null);
    setToast(isNew ? `${court.name} added.` : `${court.name} saved.`);
    await load();
  };

  if (loadError) return <Alert title="Could not load courts">{loadError}</Alert>;
  if (!courts) return <p className="muted loading-line"><Spinner /> Loading courts…</p>;

  const activeCount = courts.filter((c) => c.isActive).length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Courts</h1>
          <p className="muted subtitle">
            {courts.length} courts · {activeCount} active
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => setEditing('new')}>+ Add court</button>
      </div>

      <Alert tone="info" title="Deactivating a court keeps its booking history and only stops new bookings.">
        You can activate it again at any time.
      </Alert>
      {actionError && <Alert title={actionError} />}

      {/* Table on wide screens, stacked cards on phones (switched in CSS). */}
      <div className="card table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Sport</th>
              <th className="num">Price / hour</th>
              <th>Opening hours</th>
              <th>Status</th>
              <th className="num">Actions</th>
            </tr>
          </thead>
          <tbody>
            {courts.map((c) => (
              <tr key={c.id} className={c.isActive ? '' : 'muted-row'}>
                <td><strong>{c.name}</strong></td>
                <td><SportPill sport={c.sport} /></td>
                <td className="num">{formatPrice(c.hourlyPriceCents)}</td>
                <td>{hourRange(c.opensHour, c.closesHour - c.opensHour)}</td>
                <td><StatusBadge status={c.isActive ? 'active' : 'inactive'} /></td>
                <td className="num actions">
                  <button className="btn btn-outline btn-sm" onClick={() => setEditing(c)}>Edit</button>
                  <button className={`btn-link ${c.isActive ? 'danger' : 'ok'}`} onClick={() => toggleActive(c)}>
                    {c.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="card list court-cards">
        {courts.map((c) => (
          <li key={c.id} className={c.isActive ? '' : 'muted-row'}>
            <div className="court-cards-head">
              <strong>{c.name}</strong>
              <StatusBadge status={c.isActive ? 'active' : 'inactive'} />
            </div>
            <div className="muted small">
              <SportPill sport={c.sport} /> {formatPrice(c.hourlyPriceCents)} / hour ·{' '}
              {hourRange(c.opensHour, c.closesHour - c.opensHour)}
            </div>
            <div className="court-cards-actions">
              <button className="btn btn-outline" onClick={() => setEditing(c)}>Edit</button>
              <button className={`btn btn-soft ${c.isActive ? 'danger' : 'ok'}`} onClick={() => toggleActive(c)}>
                {c.isActive ? 'Deactivate' : 'Activate'}
              </button>
            </div>
          </li>
        ))}
      </ul>

      {editing && <CourtForm court={editing === 'new' ? null : editing} onClose={closeForm} onSaved={onSaved} />}
      {toast && <Toast message={toast} onClose={closeToast} />}
    </>
  );
}

function CourtForm({
  court,
  onClose,
  onSaved,
}: {
  court: Court | null;
  onClose: () => void;
  onSaved: (court: Court, isNew: boolean) => void;
}) {
  const [values, setValues] = useState<FormValues>(
    court
      ? {
          name: court.name,
          sport: court.sport,
          price: String(court.hourlyPriceCents / 100),
          opensHour: court.opensHour,
          closesHour: court.closesHour,
          isActive: court.isActive,
        }
      : emptyForm,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => setValues((v) => ({ ...v, [key]: value }));
  const hoursInvalid = values.closesHour <= values.opensHour;
  const priceCents = Math.round(Number(values.price.replace(',', '.')) * 100);
  const priceInvalid = !Number.isFinite(priceCents) || priceCents < 0 || values.price.trim() === '';
  const sports = SPORTS.includes(values.sport) ? SPORTS : [...SPORTS, values.sport];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (hoursInvalid || priceInvalid || !values.name.trim()) return;
    setSaving(true);
    setError(null);
    const body = {
      name: values.name.trim(),
      sport: values.sport,
      hourlyPriceCents: priceCents,
      opensHour: values.opensHour,
      closesHour: values.closesHour,
      isActive: values.isActive,
    };
    try {
      const res = court
        ? await api<{ court: Court }>(`/courts/${court.id}`, { method: 'PATCH', body })
        : await api<{ court: Court }>('/courts', { method: 'POST', body });
      onSaved(res.court, !court);
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Dialog title={court ? `Edit ${court.name}` : 'Add court'} onClose={onClose}>
      <form onSubmit={submit} noValidate className="form">
        {error && <Alert title={error} />}
        <label className="field">
          <span>Name</span>
          <input value={values.name} onChange={(e) => set('name', e.target.value)} required maxLength={80} />
        </label>
        <div className="field-row">
          <label className="field">
            <span>Sport</span>
            <select value={values.sport} onChange={(e) => set('sport', e.target.value)}>
              {sports.map((s) => <option key={s} value={s}>{capitalize(s)}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Hourly price (EUR)</span>
            <span className={`input-prefix${priceInvalid ? ' invalid' : ''}`}>
              <span aria-hidden="true">€</span>
              <input inputMode="decimal" value={values.price} onChange={(e) => set('price', e.target.value)} aria-invalid={priceInvalid} />
            </span>
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            <span>Opens at</span>
            <select value={values.opensHour} onChange={(e) => set('opensHour', Number(e.target.value))}>
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Closes at</span>
            <select
              value={values.closesHour}
              onChange={(e) => set('closesHour', Number(e.target.value))}
              aria-invalid={hoursInvalid}
              className={hoursInvalid ? 'invalid' : ''}
            >
              {Array.from({ length: 24 }, (_, i) => i + 1).map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
          </label>
        </div>
        {hoursInvalid && <p className="field-error" role="alert">Closing time must be after opening time.</p>}
        {priceInvalid && <p className="field-error" role="alert">Enter a price of 0 or more.</p>}

        <label className="toggle-box">
          <input type="checkbox" role="switch" checked={values.isActive} onChange={(e) => set('isActive', e.target.checked)} />
          <span>
            <strong>Active: open for new bookings</strong>
            <span className="muted small">Deactivating keeps the booking history and only stops new bookings.</span>
          </span>
        </label>

        <div className="dialog-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={saving || hoursInvalid || priceInvalid || !values.name.trim()}>
            {saving ? 'Saving…' : court ? 'Save changes' : 'Add court'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
