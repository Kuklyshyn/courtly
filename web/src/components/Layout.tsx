import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth';
import { Logo } from './ui';

export function Layout() {
  const { user, logout } = useAuth();
  if (!user) return null;

  const links =
    user.role === 'admin'
      ? [
          { to: '/admin/day', label: 'Day overview' },
          { to: '/admin/courts', label: 'Courts' },
        ]
      : [
          { to: '/book', label: 'Book a court' },
          { to: '/bookings', label: 'My bookings' },
        ];

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Logo />
          <nav className="nav" aria-label="Main">
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="topbar-user">
            <span className="muted">{user.name}</span>
            {user.role === 'admin' && <span className="role-badge">Admin</span>}
            <button className="btn btn-outline btn-sm" onClick={logout}>
              Log out
            </button>
          </div>
        </div>
      </header>
      <main className="page">
        <Outlet />
      </main>
    </>
  );
}
