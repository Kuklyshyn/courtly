// Types mirror the API responses. Money is in cents, times are whole hours in the facility's time zone.
export type Role = 'user' | 'admin';

export interface User {
  id: number;
  role: Role;
  name: string;
  email: string;
}

export interface Meta {
  facilityName: string;
  timezone: string;
  today: string;
}

export interface Court {
  id: number;
  name: string;
  sport: string;
  hourlyPriceCents: number;
  opensHour: number;
  closesHour: number;
  isActive: boolean;
}

export type SlotStatus = 'available' | 'taken' | 'past';

export interface Slot {
  startHour: number;
  startsAt: string;
  endsAt: string;
  status: SlotStatus;
}

export interface Booking {
  id: number;
  courtId: number;
  courtName: string;
  courtSport: string;
  userId: number;
  date: string;
  startHour: number;
  hours: number;
  startsAt: string;
  endsAt: string;
  priceCents: number;
  status: 'active' | 'cancelled';
  cancelledAt: string | null;
}

export interface DayReport {
  date: string;
  bookings: (Booking & { userName: string; userEmail: string })[];
  activeBookings: number;
  totalRevenueCents: number;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const TOKEN_KEY = 'courtly.token';

export const tokenStore = {
  get: (): string | null => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (token: string | null) => {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      // Storage can be blocked (private mode); the session then lasts until reload.
    }
  },
};

export const SESSION_EXPIRED_EVENT = 'courtly:session-expired';

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = tokenStore.get();
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: options.method ?? 'GET',
      headers: {
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your connection and try again.');
  }

  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = (data as { error?: { code?: string; message?: string } } | null)?.error;
    if (res.status === 401 && token) {
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    throw new ApiError(res.status, error?.code ?? 'UNKNOWN', error?.message ?? 'Something went wrong.');
  }
  return data as T;
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Something went wrong.';
}
