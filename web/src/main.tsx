import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { Role } from './api';
import { AuthProvider, useAuth } from './auth';
import { Layout } from './components/Layout';
import { AdminCourtsPage } from './pages/AdminCourtsPage';
import { AdminDayPage } from './pages/AdminDayPage';
import { BookPage } from './pages/BookPage';
import { LoginPage } from './pages/LoginPage';
import { MyBookingsPage } from './pages/MyBookingsPage';
import './styles.css';

const home = (role: Role) => (role === 'admin' ? '/admin/day' : '/book');

// Hides screens of the other role. This is only for convenience: the API enforces roles itself.
function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to={home(user.role)} replace />;
  return <>{children}</>;
}

function AppRoutes() {
  const { user, meta, ready } = useAuth();
  if (!ready) return null;
  if (!meta) {
    return <p className="page">Cannot reach the Courtly API. Is the backend running?</p>;
  }

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to={home(user.role)} replace /> : <LoginPage />} />
      <Route element={user ? <Layout /> : <Navigate to="/login" replace />}>
        <Route path="/book" element={<RequireRole role="user"><BookPage /></RequireRole>} />
        <Route path="/bookings" element={<RequireRole role="user"><MyBookingsPage /></RequireRole>} />
        <Route path="/admin/day" element={<RequireRole role="admin"><AdminDayPage /></RequireRole>} />
        <Route path="/admin/courts" element={<RequireRole role="admin"><AdminCourtsPage /></RequireRole>} />
      </Route>
      <Route path="*" element={<Navigate to={user ? home(user.role) : '/login'} replace />} />
    </Routes>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  </StrictMode>,
);
