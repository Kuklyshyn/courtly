import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { errorMessage } from '../api';
import { useAuth, useMeta } from '../auth';
import { Alert, Logo } from '../components/ui';

const DEMO_ACCOUNTS = [
  { email: 'admin@courtly.test', role: 'Admin' },
  { email: 'alice@courtly.test', role: 'User' },
  { email: 'bob@courtly.test', role: 'User' },
];
const DEMO_PASSWORD = 'demo123';

export function LoginPage() {
  const { login } = useAuth();
  const meta = useMeta();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const user = await login(email, password);
      navigate(user.role === 'admin' ? '/admin/day' : '/book', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login">
      <div className="login-logo">
        <Logo />
      </div>
      <form className="card login-card" onSubmit={submit} noValidate>
        <h1>Log in</h1>
        <p className="muted">Book courts at {meta.facilityName}.</p>
        {error && <Alert title={error}>Check your details and try again.</Alert>}
        <label className="field">
          <span>E-mail</span>
          <input
            type="email"
            autoComplete="username"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <label className="field">
          <span>Password</span>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Logging in…' : 'Log in'}
        </button>
      </form>

      <section className="demo-box" aria-label="Demo accounts">
        <div className="demo-head">
          <strong>Demo accounts</strong>
          <span className="muted">
            Password: <code>{DEMO_PASSWORD}</code>
          </span>
        </div>
        {DEMO_ACCOUNTS.map((a) => (
          <div className="demo-row" key={a.email}>
            <span>
              {a.email} <span className="muted">· {a.role}</span>
            </span>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                setEmail(a.email);
                setPassword(DEMO_PASSWORD);
              }}
            >
              Use
            </button>
          </div>
        ))}
      </section>
    </main>
  );
}
