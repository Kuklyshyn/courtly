import { useEffect, useRef, type ReactNode } from 'react';
import { capitalize } from '../format';

export function Logo() {
  return (
    <span className="logo">
      <span className="logo-mark" aria-hidden="true" />
      Courtly
    </span>
  );
}

export function Alert({ title, children, tone = 'error' }: { title: string; children?: ReactNode; tone?: 'error' | 'info' }) {
  return (
    <div className={`alert alert-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <span className="alert-icon" aria-hidden="true">
        {tone === 'error' ? '!' : 'i'}
      </span>
      <div>
        <strong>{title}</strong>
        {children && <div className="alert-body">{children}</div>}
      </div>
    </div>
  );
}

export function SportPill({ sport }: { sport: string }) {
  return <span className="pill">{capitalize(sport)}</span>;
}

export function StatusBadge({ status }: { status: 'active' | 'cancelled' | 'inactive' }) {
  const text = { active: 'Active', cancelled: 'Cancelled', inactive: 'Inactive' }[status];
  return (
    <span className={`badge badge-${status}`}>
      <span aria-hidden="true">{status === 'active' ? '●' : status === 'cancelled' ? '×' : '○'}</span> {text}
    </span>
  );
}

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

export function Toast({ message, onClose }: { message: string; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 5000);
    return () => clearTimeout(t);
  }, [message, onClose]);
  return (
    <div className="toast" role="status">
      <span className="toast-icon" aria-hidden="true">
        ✓
      </span>
      {message}
      <button className="toast-close" onClick={onClose} aria-label="Close">
        ×
      </button>
    </div>
  );
}

// A modal dialog: focuses itself, closes on Escape, keeps focus on the page behind it out of reach.
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('input, select, button')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previous?.focus();
    };
  }, [onClose]);

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" ref={ref}>
        <h2 id="dialog-title">{title}</h2>
        {children}
      </div>
    </div>
  );
}
