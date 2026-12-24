import type { Request, Response, NextFunction } from 'express';
import type { UserRole } from '@prisma/client';
import type { Socket } from 'socket.io';
import { AUTH_COOKIE_NAME, verifyToken, type JwtPayload } from '../lib/auth.js';
import { AppError } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';

export interface AuthenticatedRequest extends Request {
  user?: JwtPayload;
}

function extractTokenFromRequest(req: Request): string | null {
  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export async function authenticate(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractTokenFromRequest(req);
    if (!token) {
      next(new AppError(401, 'Authentication required. Please sign in.', 'UNAUTHORIZED'));
      return;
    }

    const payload = verifyToken(token);

    // Ensure user still exists and is active
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, isActive: true, role: true, displayName: true },
    });

    if (!user || !user.isActive) {
      next(new AppError(401, 'Account is disabled or no longer exists.', 'ACCOUNT_DISABLED'));
      return;
    }

    req.user = { ...payload, role: user.role, displayName: user.displayName };
    next();
  } catch {
    next(new AppError(401, 'Invalid or expired session token.', 'INVALID_TOKEN'));
  }
}

export function authorizeRoles(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'Authentication required.', 'UNAUTHORIZED'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(
        new AppError(
          403,
          `Access denied. This resource requires one of the following roles: ${allowedRoles.join(', ')}.`,
          'FORBIDDEN',
        ),
      );
      return;
    }
    next();
  };
}

function parseCookieHeader(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = value;
  }
  return result;
}

export interface AuthenticatedSocket extends Socket {
  data: {
    user?: JwtPayload;
  };
}

export async function authenticateSocket(
  socket: AuthenticatedSocket,
  next: (err?: Error) => void,
): Promise<void> {
  try {
    const authToken = socket.handshake.auth?.token as string | undefined;
    const cookies = parseCookieHeader(socket.handshake.headers.cookie);
    const token = authToken || cookies[AUTH_COOKIE_NAME];

    if (!token) {
      next(new Error('UNAUTHORIZED'));
      return;
    }

    const payload = verifyToken(token);
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, isActive: true, role: true, displayName: true },
    });
    if (!user || !user.isActive) {
      next(new Error('ACCOUNT_DISABLED'));
      return;
    }

    socket.data.user = { ...payload, role: user.role, displayName: user.displayName };
    next();
  } catch {
    next(new Error('INVALID_TOKEN'));
  }
}
