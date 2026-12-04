import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import { config } from './config';
import { pool } from './db/pool';
import { forbidden, unauthorized } from './errors';

export type Role = 'user' | 'admin';
export interface AuthUser {
  id: number;
  role: Role;
  name: string;
  email: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

const TOKEN_TTL = '8h';

export async function login(email: string, password: string): Promise<{ token: string; user: AuthUser }> {
  const { rows } = await pool.query<AuthUser & { password_hash: string }>(
    'SELECT id, role, name, email, password_hash FROM users WHERE email = $1',
    [email],
  );
  const row = rows[0];
  // Same error whether the e-mail or the password is wrong, so the API does not reveal which accounts exist.
  if (!row || !(await bcrypt.compare(password, row.password_hash))) {
    throw unauthorized('Wrong e-mail or password.');
  }
  const user: AuthUser = { id: row.id, role: row.role, name: row.name, email: row.email };
  return { token: signToken(user), user };
}

// The role is inside the token, so a role change takes effect at the next login (tokens live 8 hours).
export function signToken(user: AuthUser): string {
  return jwt.sign({ role: user.role, name: user.name, email: user.email }, config.jwtSecret, {
    subject: String(user.id),
    expiresIn: TOKEN_TTL,
  });
}

// Reads "Authorization: Bearer <jwt>" and puts the user on req.user.
export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization ?? '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw unauthorized();
  }
  try {
    const payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    req.user = {
      id: Number(payload.sub),
      role: payload.role as Role,
      name: String(payload.name),
      email: String(payload.email),
    };
  } catch {
    throw unauthorized('Your session has expired. Please log in again.');
  }
  next();
}

// Role checks live on the API. The UI hides admin screens too, but that is only convenience.
export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (req.user?.role !== 'admin') {
    throw forbidden('Only admins can do this.');
  }
  next();
}

export function currentUser(req: Request): AuthUser {
  if (!req.user) throw unauthorized();
  return req.user;
}
