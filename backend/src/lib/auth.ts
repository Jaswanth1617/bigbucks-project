import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import type { UserRole } from '@prisma/client';
import { env } from '../config/env.js';

export const AUTH_COOKIE_NAME = 'campusride_token';

export interface JwtPayload {
  userId: string;
  role: UserRole;
  displayName: string;
  studentId?: string;
  teacherId?: string;
  driverId?: string;
  busId?: string;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function verifyToken(token: string): JwtPayload {
  return jwt.verify(token, env.JWT_SECRET) as JwtPayload;
}

export function generateTempPassword(prefix = 'Ride'): string {
  const random = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `${prefix}@${random}`;
}

export function generateResetToken(): { raw: string; hash: string } {
  const raw = crypto.randomBytes(24).toString('hex');
  const hash = crypto.createHash('sha256').update(raw).digest('hex');
  return { raw, hash };
}

export function hashResetToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}
