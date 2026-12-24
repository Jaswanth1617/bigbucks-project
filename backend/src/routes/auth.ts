import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import {
  AUTH_COOKIE_NAME,
  generateResetToken,
  hashPassword,
  hashResetToken,
  signToken,
  verifyPassword,
  type JwtPayload,
} from '../lib/auth.js';
import { AppError, asyncHandler } from '../lib/errors.js';
import { authenticate, type AuthenticatedRequest } from '../middleware/auth.js';
import { env } from '../config/env.js';

const router = Router();

const loginSchema = z.discriminatedUnion('role', [
  z.object({
    role: z.literal('STUDENT'),
    registrationNumber: z.string().trim().min(1, 'Registration number is required'),
    studentName: z.string().trim().min(1, 'Student name is required'),
    password: z.string().min(1, 'Password is required'),
  }),
  z.object({
    role: z.literal('TEACHER'),
    teacherId: z.string().trim().min(1, 'Teacher ID is required'),
    teacherName: z.string().trim().min(1, 'Teacher name is required'),
    password: z.string().min(1, 'Password is required'),
  }),
  z.object({
    role: z.literal('DRIVER'),
    busNumber: z.string().trim().min(1, 'Bus number is required'),
    busName: z.string().trim().min(1, 'Bus name is required'),
    password: z.string().min(1, 'Password is required'),
  }),
  z.object({
    role: z.literal('ADMIN'),
    username: z.string().trim().min(1, 'Admin username is required'),
    password: z.string().min(1, 'Password is required'),
  }),
]);

function setAuthCookie(res: Parameters<Parameters<typeof router.post>[1]>[1], token: string) {
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE,
    maxAge: 12 * 60 * 60 * 1000,
    path: '/',
  });
}

function normalize(s: string) {
  return s.trim().replace(/\s+/g, ' ').toLowerCase();
}

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const body = loginSchema.parse(req.body);

    let payload: JwtPayload | null = null;
    let userRecord: {
      id: string;
      role: 'ADMIN' | 'DRIVER' | 'STUDENT' | 'TEACHER';
      displayName: string;
      email: string | null;
      phone: string | null;
      passwordHash: string;
      isActive: boolean;
      mustChangePassword: boolean;
    } | null = null;
    let profile: Record<string, unknown> = {};

    if (body.role === 'STUDENT') {
      const student = await prisma.student.findFirst({
        where: { registrationNumber: { equals: body.registrationNumber, mode: 'insensitive' } },
        include: { user: true },
      });
      if (!student || normalize(student.studentName) !== normalize(body.studentName)) {
        throw new AppError(401, 'Invalid student credentials.', 'INVALID_CREDENTIALS');
      }
      userRecord = student.user;
      payload = {
        userId: student.user.id,
        role: 'STUDENT',
        displayName: student.studentName,
        studentId: student.id,
      };
      profile = {
        studentId: student.id,
        registrationNumber: student.registrationNumber,
        studentName: student.studentName,
        department: student.department,
        yearOfStudy: student.yearOfStudy,
      };
    } else if (body.role === 'TEACHER') {
      const teacher = await prisma.teacher.findFirst({
        where: { teacherId: { equals: body.teacherId, mode: 'insensitive' } },
        include: { user: true },
      });
      if (!teacher || normalize(teacher.teacherName) !== normalize(body.teacherName)) {
        throw new AppError(401, 'Invalid teacher credentials.', 'INVALID_CREDENTIALS');
      }
      userRecord = teacher.user;
      payload = {
        userId: teacher.user.id,
        role: 'TEACHER',
        displayName: teacher.teacherName,
        teacherId: teacher.id,
      };
      profile = {
        teacherId: teacher.id,
        teacherCode: teacher.teacherId,
        teacherName: teacher.teacherName,
        department: teacher.department,
      };
    } else if (body.role === 'DRIVER') {
      const bus = await prisma.bus.findFirst({
        where: { busNumber: { equals: body.busNumber, mode: 'insensitive' } },
        include: {
          assignments: {
            where: { isActive: true },
            include: { driver: { include: { user: true } } },
            orderBy: { assignedAt: 'desc' },
            take: 1,
          },
        },
      });
      if (!bus || normalize(bus.busName) !== normalize(body.busName)) {
        throw new AppError(401, 'Invalid bus or driver credentials.', 'INVALID_CREDENTIALS');
      }
      const assignment = bus.assignments[0];
      if (!assignment) {
        throw new AppError(401, 'No driver is currently assigned to this bus.', 'NO_DRIVER_ASSIGNED');
      }
      userRecord = assignment.driver.user;
      payload = {
        userId: assignment.driver.user.id,
        role: 'DRIVER',
        displayName: assignment.driver.driverName,
        driverId: assignment.driver.id,
        busId: bus.id,
      };
      profile = {
        driverId: assignment.driver.id,
        driverName: assignment.driver.driverName,
        busId: bus.id,
        busNumber: bus.busNumber,
        busName: bus.busName,
      };
    } else {
      const admin = await prisma.user.findFirst({
        where: {
          role: 'ADMIN',
          username: { equals: body.username, mode: 'insensitive' },
        },
      });
      if (!admin) {
        throw new AppError(401, 'Invalid admin credentials.', 'INVALID_CREDENTIALS');
      }
      userRecord = admin;
      payload = {
        userId: admin.id,
        role: 'ADMIN',
        displayName: admin.displayName,
      };
      profile = { username: admin.username };
    }

    if (!userRecord || !payload) {
      throw new AppError(401, 'Invalid credentials.', 'INVALID_CREDENTIALS');
    }
    if (!userRecord.isActive) {
      throw new AppError(403, 'This account has been deactivated. Contact the transport administrator.', 'ACCOUNT_DISABLED');
    }

    const passwordOk = await verifyPassword(body.password, userRecord.passwordHash);
    if (!passwordOk) {
      throw new AppError(401, 'Invalid password. Please try again.', 'INVALID_CREDENTIALS');
    }

    await prisma.user.update({
      where: { id: userRecord.id },
      data: { lastLoginAt: new Date() },
    });

    const token = signToken(payload);
    setAuthCookie(res, token);

    res.json({
      token,
      user: {
        id: userRecord.id,
        role: userRecord.role,
        displayName: userRecord.displayName,
        email: userRecord.email,
        phone: userRecord.phone,
        mustChangePassword: userRecord.mustChangePassword,
        profile,
      },
    });
  }),
);

router.post('/logout', (_req, res) => {
  res.clearCookie(AUTH_COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.userId },
      include: {
        student: true,
        teacher: true,
        driver: {
          include: {
            assignments: {
              where: { isActive: true },
              include: { bus: true },
              take: 1,
            },
          },
        },
      },
    });
    if (!user) throw new AppError(404, 'User not found.', 'NOT_FOUND');

    let profile: Record<string, unknown> = {};
    if (user.student) {
      profile = {
        studentId: user.student.id,
        registrationNumber: user.student.registrationNumber,
        studentName: user.student.studentName,
        department: user.student.department,
        yearOfStudy: user.student.yearOfStudy,
      };
    } else if (user.teacher) {
      profile = {
        teacherId: user.teacher.id,
        teacherCode: user.teacher.teacherId,
        teacherName: user.teacher.teacherName,
        department: user.teacher.department,
      };
    } else if (user.driver) {
      const assignment = user.driver.assignments[0];
      profile = {
        driverId: user.driver.id,
        driverName: user.driver.driverName,
        licenseNumber: user.driver.licenseNumber,
        busId: assignment?.bus.id ?? null,
        busNumber: assignment?.bus.busNumber ?? null,
        busName: assignment?.bus.busName ?? null,
      };
    } else {
      profile = { username: user.username };
    }

    res.json({
      user: {
        id: user.id,
        role: user.role,
        displayName: user.displayName,
        email: user.email,
        phone: user.phone,
        mustChangePassword: user.mustChangePassword,
        profile,
      },
    });
  }),
);

router.post(
  '/change-password',
  authenticate,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8, 'New password must be at least 8 characters'),
    });
    const body = schema.parse(req.body);

    const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
    if (!user) throw new AppError(404, 'User not found.', 'NOT_FOUND');

    const ok = await verifyPassword(body.currentPassword, user.passwordHash);
    if (!ok) throw new AppError(400, 'Current password is incorrect.', 'INVALID_PASSWORD');

    const passwordHash = await hashPassword(body.newPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, mustChangePassword: false },
    });

    res.json({ ok: true, message: 'Password updated successfully.' });
  }),
);

router.post(
  '/request-reset',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      identifier: z.string().trim().min(1),
      role: z.enum(['STUDENT', 'TEACHER', 'DRIVER', 'ADMIN']),
    });
    const { identifier, role } = schema.parse(req.body);

    let userId: string | null = null;
    if (role === 'ADMIN') {
      const u = await prisma.user.findFirst({ where: { role: 'ADMIN', username: { equals: identifier, mode: 'insensitive' } } });
      userId = u?.id ?? null;
    } else if (role === 'STUDENT') {
      const s = await prisma.student.findFirst({ where: { registrationNumber: { equals: identifier, mode: 'insensitive' } } });
      userId = s?.userId ?? null;
    } else if (role === 'TEACHER') {
      const t = await prisma.teacher.findFirst({ where: { teacherId: { equals: identifier, mode: 'insensitive' } } });
      userId = t?.userId ?? null;
    } else {
      const b = await prisma.bus.findFirst({
        where: { busNumber: { equals: identifier, mode: 'insensitive' } },
        include: { assignments: { where: { isActive: true }, include: { driver: true }, take: 1 } },
      });
      userId = b?.assignments[0]?.driver.userId ?? null;
    }

    if (userId) {
      const { raw, hash } = generateResetToken();
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
      await prisma.user.update({
        where: { id: userId },
        data: { resetTokenHash: hash, resetTokenExpiresAt: expiresAt },
      });
      // Notify admins to assist if no email gateway is configured
      const admins = await prisma.user.findMany({ where: { role: 'ADMIN', isActive: true }, select: { id: true } });
      if (admins.length > 0) {
        await prisma.notification.createMany({
          data: admins.map((a) => ({
            userId: a.id,
            type: 'PASSWORD_RESET',
            title: 'Password Reset Requested',
            message: `A ${role.toLowerCase()} account (${identifier}) requested a password reset.`,
          })),
        });
      }
      // Only return reset token in non-production for easy testing
      res.json({
        ok: true,
        message: 'If the account exists, a password reset request has been registered. Please contact your admin or use the reset token.',
        ...(env.NODE_ENV !== 'production' ? { devResetToken: raw } : {}),
      });
      return;
    }

    res.json({
      ok: true,
      message: 'If the account exists, a password reset request has been registered.',
    });
  }),
);

router.post(
  '/reset-password',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      token: z.string().min(10),
      newPassword: z.string().min(8, 'Password must be at least 8 characters'),
    });
    const { token, newPassword } = schema.parse(req.body);
    const hash = hashResetToken(token);

    const user = await prisma.user.findFirst({
      where: {
        resetTokenHash: hash,
        resetTokenExpiresAt: { gt: new Date() },
      },
    });
    if (!user) {
      throw new AppError(400, 'Reset token is invalid or has expired.', 'INVALID_RESET_TOKEN');
    }

    const passwordHash = await hashPassword(newPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        mustChangePassword: false,
        resetTokenHash: null,
        resetTokenExpiresAt: null,
      },
    });

    res.json({ ok: true, message: 'Password has been reset. You may now sign in.' });
  }),
);

export default router;
