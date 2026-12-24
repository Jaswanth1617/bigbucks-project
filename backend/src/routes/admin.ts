import { Router } from 'express';
import { z } from 'zod';
import { UserRole } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { generateTempPassword, hashPassword } from '../lib/auth.js';
import { AppError, asyncHandler } from '../lib/errors.js';
import { authenticate, authorizeRoles } from '../middleware/auth.js';
import { computeRoutePolyline, ensureRoutePolyline, getActiveProviderMetadata } from '../services/routing/index.js';
import { pruneOldGpsHistory, broadcastRouteArrivals } from '../services/tripService.js';
import { stopSimulation } from '../services/simulatorService.js';
import { expireStaleWaitRequests } from '../services/waitRequestService.js';
import { env } from '../config/env.js';

const router = Router();
router.use(authenticate, authorizeRoles('ADMIN'));

// ============================================================
// OVERVIEW
// ============================================================
router.get(
  '/overview',
  asyncHandler(async (_req, res) => {
    await expireStaleWaitRequests();

    const [
      totalBuses,
      activeBusesCount,
      totalStudents,
      totalTeachers,
      totalDrivers,
      activeTripsCount,
      completedTrips,
      activeWaitRequests,
      recentTrips,
      recentWaitRequests,
      liveTrips,
    ] = await Promise.all([
      prisma.bus.count(),
      prisma.bus.count({ where: { isActive: true } }),
      prisma.student.count(),
      prisma.teacher.count(),
      prisma.driver.count(),
      prisma.trip.count({ where: { status: { in: ['ACTIVE', 'PAUSED'] } } }),
      prisma.trip.count({ where: { status: 'COMPLETED' } }),
      prisma.waitRequest.count({ where: { status: 'PENDING', expiresAt: { gt: new Date() } } }),
      prisma.trip.findMany({
        include: {
          bus: { select: { busNumber: true, busName: true } },
          driver: { select: { driverName: true } },
          route: { select: { routeCode: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 8,
      }),
      prisma.waitRequest.findMany({
        include: {
          bus: { select: { busNumber: true, busName: true } },
          stop: { select: { stopName: true } },
          student: { select: { studentName: true, registrationNumber: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 8,
      }),
      prisma.trip.findMany({
        where: { status: { in: ['ACTIVE', 'PAUSED'] } },
        include: {
          bus: { select: { id: true, busNumber: true, busName: true } },
          driver: { select: { driverName: true } },
          route: {
            select: {
              id: true,
              routeCode: true,
              name: true,
              colorHex: true,
              direction: true,
              stops: { orderBy: { sequenceOrder: 'asc' } },
            },
          },
        },
      }),
    ]);

    const nowMs = Date.now();
    res.json({
      stats: {
        totalBuses,
        activeBuses: activeBusesCount,
        totalStudents,
        totalTeachers,
        totalDrivers,
        currentlyActiveBuses: activeTripsCount,
        completedTrips,
        activeWaitRequests,
      },
      routing: getActiveProviderMetadata(),
      liveTrips: liveTrips.map((t) => ({
        tripId: t.id,
        busId: t.busId,
        busNumber: t.bus.busNumber,
        busName: t.bus.busName,
        driverName: t.driver.driverName,
        routeId: t.routeId,
        routeCode: t.route.routeCode,
        routeName: t.route.name,
        routeColor: t.route.colorHex,
        status: t.status,
        isSimulated: t.isSimulated,
        lat: t.lastLat,
        lng: t.lastLng,
        speedMps: t.lastSpeedMps,
        heading: t.lastHeading,
        accuracyMeters: t.lastAccuracyMeters,
        lastLocationAt: t.lastLocationAt?.toISOString() ?? null,
        gpsAgeSeconds: t.lastLocationAt ? Math.max(0, Math.round((nowMs - t.lastLocationAt.getTime()) / 1000)) : null,
        isGpsStale: !t.lastLocationAt || (nowMs - t.lastLocationAt.getTime()) / 1000 > env.GPS_STALE_SECONDS,
        passedStopSequence: t.passedStopSequence,
        nextStopName: t.route.stops.find((s) => s.sequenceOrder > t.passedStopSequence)?.stopName ?? null,
        startedAt: t.startedAt?.toISOString() ?? null,
      })),
      recentTrips: recentTrips.map((t) => ({
        id: t.id,
        busNumber: t.bus.busNumber,
        busName: t.bus.busName,
        driverName: t.driver.driverName,
        routeCode: t.route.routeCode,
        routeName: t.route.name,
        status: t.status,
        isSimulated: t.isSimulated,
        startedAt: t.startedAt?.toISOString() ?? null,
        endedAt: t.endedAt?.toISOString() ?? null,
      })),
      recentWaitRequests: recentWaitRequests.map((w) => ({
        id: w.id,
        busNumber: w.bus.busNumber,
        busName: w.bus.busName,
        stopName: w.stop.stopName,
        studentName: w.student.studentName,
        registrationNumber: w.student.registrationNumber,
        status: w.status,
        studentWalkEtaSecs: w.studentWalkEtaSecs,
        busEtaAtRequestSecs: w.busEtaAtRequestSecs,
        createdAt: w.createdAt.toISOString(),
      })),
    });
  }),
);

// ============================================================
// STUDENTS
// ============================================================
router.get(
  '/students',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const students = await prisma.student.findMany({
      where: q
        ? {
            OR: [
              { registrationNumber: { contains: q, mode: 'insensitive' } },
              { studentName: { contains: q, mode: 'insensitive' } },
              { department: { contains: q, mode: 'insensitive' } },
            ],
          }
        : undefined,
      include: {
        user: { select: { id: true, email: true, phone: true, isActive: true, mustChangePassword: true, lastLoginAt: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ students });
  }),
);

router.post(
  '/students',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      registrationNumber: z.string().trim().min(2),
      studentName: z.string().trim().min(2),
      password: z.string().min(6).optional(),
      department: z.string().trim().optional(),
      yearOfStudy: z.coerce.number().int().min(1).max(6).optional(),
      email: z.string().email().optional().or(z.literal('')),
      phone: z.string().optional(),
    });
    const body = schema.parse(req.body);
    const tempPassword = body.password || generateTempPassword('Stu');
    const passwordHash = await hashPassword(tempPassword);

    const user = await prisma.user.create({
      data: {
        role: UserRole.STUDENT,
        displayName: body.studentName,
        email: body.email || null,
        phone: body.phone || null,
        passwordHash,
        mustChangePassword: !body.password,
        isActive: true,
        student: {
          create: {
            registrationNumber: body.registrationNumber.toUpperCase(),
            studentName: body.studentName,
            department: body.department || null,
            yearOfStudy: body.yearOfStudy ?? null,
          },
        },
      },
      include: { student: true },
    });

    res.status(201).json({
      student: { ...user.student, user: { id: user.id, email: user.email, phone: user.phone, isActive: user.isActive, mustChangePassword: user.mustChangePassword } },
      temporaryPassword: tempPassword,
    });
  }),
);

router.patch(
  '/students/:id',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      registrationNumber: z.string().trim().min(2).optional(),
      studentName: z.string().trim().min(2).optional(),
      department: z.string().trim().nullable().optional(),
      yearOfStudy: z.coerce.number().int().min(1).max(6).nullable().optional(),
      email: z.string().email().nullable().optional().or(z.literal('')),
      phone: z.string().nullable().optional(),
      isActive: z.boolean().optional(),
    });
    const body = schema.parse(req.body);

    const existing = await prisma.student.findUnique({ where: { id: String(req.params.id) } });
    if (!existing) throw new AppError(404, 'Student not found.', 'NOT_FOUND');

    const [student] = await prisma.$transaction([
      prisma.student.update({
        where: { id: String(req.params.id) },
        data: {
          ...(body.registrationNumber ? { registrationNumber: body.registrationNumber.toUpperCase() } : {}),
          ...(body.studentName ? { studentName: body.studentName } : {}),
          ...(body.department !== undefined ? { department: body.department } : {}),
          ...(body.yearOfStudy !== undefined ? { yearOfStudy: body.yearOfStudy } : {}),
        },
        include: { user: { select: { id: true, email: true, phone: true, isActive: true, mustChangePassword: true } } },
      }),
      prisma.user.update({
        where: { id: existing.userId },
        data: {
          ...(body.studentName ? { displayName: body.studentName } : {}),
          ...(body.email !== undefined ? { email: body.email || null } : {}),
          ...(body.phone !== undefined ? { phone: body.phone } : {}),
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        },
      }),
    ]);

    const refreshed = await prisma.student.findUnique({
      where: { id: student.id },
      include: { user: { select: { id: true, email: true, phone: true, isActive: true, mustChangePassword: true, lastLoginAt: true } } },
    });
    res.json({ student: refreshed });
  }),
);

router.post(
  '/students/:id/reset-password',
  asyncHandler(async (req, res) => {
    const newPassword =
      typeof req.body?.password === 'string' && req.body.password.length >= 6
        ? req.body.password
        : generateTempPassword('Stu');
    const student = await prisma.student.findUnique({ where: { id: String(req.params.id) } });
    if (!student) throw new AppError(404, 'Student not found.', 'NOT_FOUND');

    await prisma.user.update({
      where: { id: student.userId },
      data: { passwordHash: await hashPassword(newPassword), mustChangePassword: true },
    });
    res.json({ ok: true, temporaryPassword: newPassword });
  }),
);

router.delete(
  '/students/:id',
  asyncHandler(async (req, res) => {
    const student = await prisma.student.findUnique({ where: { id: String(req.params.id) } });
    if (!student) throw new AppError(404, 'Student not found.', 'NOT_FOUND');
    await prisma.user.delete({ where: { id: student.userId } });
    res.json({ ok: true });
  }),
);

// ============================================================
// TEACHERS
// ============================================================
router.get(
  '/teachers',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const teachers = await prisma.teacher.findMany({
      where: q
        ? {
            OR: [
              { teacherId: { contains: q, mode: 'insensitive' } },
              { teacherName: { contains: q, mode: 'insensitive' } },
              { department: { contains: q, mode: 'insensitive' } },
            ],
          }
        : undefined,
      include: {
        user: { select: { id: true, email: true, phone: true, isActive: true, mustChangePassword: true, lastLoginAt: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ teachers });
  }),
);

router.post(
  '/teachers',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      teacherId: z.string().trim().min(2),
      teacherName: z.string().trim().min(2),
      password: z.string().min(6).optional(),
      department: z.string().trim().optional(),
      email: z.string().email().optional().or(z.literal('')),
      phone: z.string().optional(),
    });
    const body = schema.parse(req.body);
    const tempPassword = body.password || generateTempPassword('Tch');

    const user = await prisma.user.create({
      data: {
        role: UserRole.TEACHER,
        displayName: body.teacherName,
        email: body.email || null,
        phone: body.phone || null,
        passwordHash: await hashPassword(tempPassword),
        mustChangePassword: !body.password,
        isActive: true,
        teacher: {
          create: {
            teacherId: body.teacherId.toUpperCase(),
            teacherName: body.teacherName,
            department: body.department || null,
          },
        },
      },
      include: { teacher: true },
    });

    res.status(201).json({
      teacher: { ...user.teacher, user: { id: user.id, email: user.email, phone: user.phone, isActive: user.isActive, mustChangePassword: user.mustChangePassword } },
      temporaryPassword: tempPassword,
    });
  }),
);

router.patch(
  '/teachers/:id',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      teacherId: z.string().trim().min(2).optional(),
      teacherName: z.string().trim().min(2).optional(),
      department: z.string().trim().nullable().optional(),
      email: z.string().email().nullable().optional().or(z.literal('')),
      phone: z.string().nullable().optional(),
      isActive: z.boolean().optional(),
    });
    const body = schema.parse(req.body);

    const existing = await prisma.teacher.findUnique({ where: { id: String(req.params.id) } });
    if (!existing) throw new AppError(404, 'Teacher not found.', 'NOT_FOUND');

    await prisma.$transaction([
      prisma.teacher.update({
        where: { id: String(req.params.id) },
        data: {
          ...(body.teacherId ? { teacherId: body.teacherId.toUpperCase() } : {}),
          ...(body.teacherName ? { teacherName: body.teacherName } : {}),
          ...(body.department !== undefined ? { department: body.department } : {}),
        },
      }),
      prisma.user.update({
        where: { id: existing.userId },
        data: {
          ...(body.teacherName ? { displayName: body.teacherName } : {}),
          ...(body.email !== undefined ? { email: body.email || null } : {}),
          ...(body.phone !== undefined ? { phone: body.phone } : {}),
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        },
      }),
    ]);

    const refreshed = await prisma.teacher.findUnique({
      where: { id: String(req.params.id) },
      include: { user: { select: { id: true, email: true, phone: true, isActive: true, mustChangePassword: true, lastLoginAt: true } } },
    });
    res.json({ teacher: refreshed });
  }),
);

router.post(
  '/teachers/:id/reset-password',
  asyncHandler(async (req, res) => {
    const newPassword =
      typeof req.body?.password === 'string' && req.body.password.length >= 6
        ? req.body.password
        : generateTempPassword('Tch');
    const teacher = await prisma.teacher.findUnique({ where: { id: String(req.params.id) } });
    if (!teacher) throw new AppError(404, 'Teacher not found.', 'NOT_FOUND');
    await prisma.user.update({
      where: { id: teacher.userId },
      data: { passwordHash: await hashPassword(newPassword), mustChangePassword: true },
    });
    res.json({ ok: true, temporaryPassword: newPassword });
  }),
);

router.delete(
  '/teachers/:id',
  asyncHandler(async (req, res) => {
    const teacher = await prisma.teacher.findUnique({ where: { id: String(req.params.id) } });
    if (!teacher) throw new AppError(404, 'Teacher not found.', 'NOT_FOUND');
    await prisma.user.delete({ where: { id: teacher.userId } });
    res.json({ ok: true });
  }),
);

// ============================================================
// DRIVERS
// ============================================================
router.get(
  '/drivers',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const drivers = await prisma.driver.findMany({
      where: q
        ? {
            OR: [
              { driverName: { contains: q, mode: 'insensitive' } },
              { licenseNumber: { contains: q, mode: 'insensitive' } },
              {
                assignments: {
                  some: {
                    isActive: true,
                    bus: {
                      OR: [
                        { busNumber: { contains: q, mode: 'insensitive' } },
                        { busName: { contains: q, mode: 'insensitive' } },
                      ],
                    },
                  },
                },
              },
            ],
          }
        : undefined,
      include: {
        user: { select: { id: true, email: true, phone: true, isActive: true, mustChangePassword: true, lastLoginAt: true } },
        assignments: {
          where: { isActive: true },
          include: { bus: { select: { id: true, busNumber: true, busName: true } } },
          take: 1,
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ drivers });
  }),
);

router.post(
  '/drivers',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      driverName: z.string().trim().min(2),
      busId: z.string().optional(),
      busNumber: z.string().trim().optional(),
      busName: z.string().trim().optional(),
      password: z.string().min(6).optional(),
      licenseNumber: z.string().trim().optional(),
      phone: z.string().optional(),
      email: z.string().email().optional().or(z.literal('')),
    });
    const body = schema.parse(req.body);
    const tempPassword = body.password || generateTempPassword('Drv');

    let targetBusId = body.busId;
    if (!targetBusId && body.busNumber && body.busName) {
      const bus = await prisma.bus.upsert({
        where: { busNumber: body.busNumber.toUpperCase() },
        update: { busName: body.busName },
        create: { busNumber: body.busNumber.toUpperCase(), busName: body.busName },
      });
      targetBusId = bus.id;
    }

    const user = await prisma.user.create({
      data: {
        role: UserRole.DRIVER,
        displayName: body.driverName,
        email: body.email || null,
        phone: body.phone || null,
        passwordHash: await hashPassword(tempPassword),
        mustChangePassword: !body.password,
        isActive: true,
        driver: {
          create: {
            driverName: body.driverName,
            licenseNumber: body.licenseNumber || null,
            phone: body.phone || null,
          },
        },
      },
      include: { driver: true },
    });

    if (targetBusId && user.driver) {
      await prisma.busAssignment.updateMany({
        where: { busId: targetBusId, isActive: true },
        data: { isActive: false, endedAt: new Date() },
      });
      await prisma.busAssignment.create({
        data: { busId: targetBusId, driverId: user.driver.id, isActive: true },
      });
    }

    const refreshed = await prisma.driver.findUnique({
      where: { id: user.driver!.id },
      include: {
        user: { select: { id: true, email: true, phone: true, isActive: true, mustChangePassword: true } },
        assignments: { where: { isActive: true }, include: { bus: true } },
      },
    });
    res.status(201).json({ driver: refreshed, temporaryPassword: tempPassword });
  }),
);

router.patch(
  '/drivers/:id',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      driverName: z.string().trim().min(2).optional(),
      licenseNumber: z.string().trim().nullable().optional(),
      phone: z.string().nullable().optional(),
      email: z.string().email().nullable().optional().or(z.literal('')),
      isActive: z.boolean().optional(),
      busId: z.string().nullable().optional(),
    });
    const body = schema.parse(req.body);
    const existing = await prisma.driver.findUnique({ where: { id: String(req.params.id) } });
    if (!existing) throw new AppError(404, 'Driver not found.', 'NOT_FOUND');

    await prisma.$transaction([
      prisma.driver.update({
        where: { id: String(req.params.id) },
        data: {
          ...(body.driverName ? { driverName: body.driverName } : {}),
          ...(body.licenseNumber !== undefined ? { licenseNumber: body.licenseNumber } : {}),
          ...(body.phone !== undefined ? { phone: body.phone } : {}),
        },
      }),
      prisma.user.update({
        where: { id: existing.userId },
        data: {
          ...(body.driverName ? { displayName: body.driverName } : {}),
          ...(body.phone !== undefined ? { phone: body.phone } : {}),
          ...(body.email !== undefined ? { email: body.email || null } : {}),
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        },
      }),
    ]);

    if (body.busId !== undefined) {
      // End previous assignments for this driver
      await prisma.busAssignment.updateMany({
        where: { driverId: String(req.params.id), isActive: true },
        data: { isActive: false, endedAt: new Date() },
      });
      if (body.busId) {
        // Also deactivate any existing driver on the target bus
        await prisma.busAssignment.updateMany({
          where: { busId: body.busId, isActive: true },
          data: { isActive: false, endedAt: new Date() },
        });
        await prisma.busAssignment.create({
          data: { busId: body.busId, driverId: String(req.params.id), isActive: true },
        });
      }
    }

    const refreshed = await prisma.driver.findUnique({
      where: { id: String(req.params.id) },
      include: {
        user: { select: { id: true, email: true, phone: true, isActive: true, mustChangePassword: true, lastLoginAt: true } },
        assignments: { where: { isActive: true }, include: { bus: true } },
      },
    });
    res.json({ driver: refreshed });
  }),
);

router.post(
  '/drivers/:id/reset-password',
  asyncHandler(async (req, res) => {
    const newPassword =
      typeof req.body?.password === 'string' && req.body.password.length >= 6
        ? req.body.password
        : generateTempPassword('Drv');
    const driver = await prisma.driver.findUnique({ where: { id: String(req.params.id) } });
    if (!driver) throw new AppError(404, 'Driver not found.', 'NOT_FOUND');
    await prisma.user.update({
      where: { id: driver.userId },
      data: { passwordHash: await hashPassword(newPassword), mustChangePassword: true },
    });
    res.json({ ok: true, temporaryPassword: newPassword });
  }),
);

router.delete(
  '/drivers/:id',
  asyncHandler(async (req, res) => {
    const driver = await prisma.driver.findUnique({ where: { id: String(req.params.id) } });
    if (!driver) throw new AppError(404, 'Driver not found.', 'NOT_FOUND');
    await prisma.user.delete({ where: { id: driver.userId } });
    res.json({ ok: true });
  }),
);

// ============================================================
// BUSES
// ============================================================
router.get(
  '/buses',
  asyncHandler(async (_req, res) => {
    const buses = await prisma.bus.findMany({
      include: {
        currentRoute: {
          include: { stops: { orderBy: { sequenceOrder: 'asc' } } },
        },
        assignments: {
          where: { isActive: true },
          include: { driver: { select: { id: true, driverName: true, phone: true } } },
          take: 1,
        },
        trips: {
          where: { status: { in: ['ACTIVE', 'PAUSED'] } },
          take: 1,
          select: { id: true, status: true, isSimulated: true, lastLocationAt: true },
        },
      },
      orderBy: { busNumber: 'asc' },
    });

    res.json({
      buses: buses.map((b) => ({
        ...b,
        activeDriver: b.assignments[0]?.driver ?? null,
        activeTrip: b.trips[0] ?? null,
      })),
    });
  }),
);

router.post(
  '/buses',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      busNumber: z.string().trim().min(1),
      busName: z.string().trim().min(2),
      registrationPlate: z.string().trim().optional(),
      capacity: z.coerce.number().int().min(10).max(120).default(45),
      currentRouteId: z.string().nullable().optional(),
      driverId: z.string().nullable().optional(),
      isActive: z.boolean().default(true),
    });
    const body = schema.parse(req.body);

    const bus = await prisma.bus.create({
      data: {
        busNumber: body.busNumber.toUpperCase(),
        busName: body.busName,
        registrationPlate: body.registrationPlate || null,
        capacity: body.capacity,
        currentRouteId: body.currentRouteId || null,
        isActive: body.isActive,
      },
    });

    if (body.driverId) {
      await prisma.busAssignment.updateMany({
        where: { driverId: body.driverId, isActive: true },
        data: { isActive: false, endedAt: new Date() },
      });
      await prisma.busAssignment.create({
        data: { busId: bus.id, driverId: body.driverId, isActive: true },
      });
    }

    res.status(201).json({ bus });
  }),
);

router.patch(
  '/buses/:id',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      busNumber: z.string().trim().min(1).optional(),
      busName: z.string().trim().min(2).optional(),
      registrationPlate: z.string().trim().nullable().optional(),
      capacity: z.coerce.number().int().min(10).max(120).optional(),
      currentRouteId: z.string().nullable().optional(),
      driverId: z.string().nullable().optional(),
      isActive: z.boolean().optional(),
    });
    const body = schema.parse(req.body);

    const bus = await prisma.bus.update({
      where: { id: String(req.params.id) },
      data: {
        ...(body.busNumber ? { busNumber: body.busNumber.toUpperCase() } : {}),
        ...(body.busName ? { busName: body.busName } : {}),
        ...(body.registrationPlate !== undefined ? { registrationPlate: body.registrationPlate } : {}),
        ...(body.capacity !== undefined ? { capacity: body.capacity } : {}),
        ...(body.currentRouteId !== undefined ? { currentRouteId: body.currentRouteId || null } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
    });

    if (body.driverId !== undefined) {
      await prisma.busAssignment.updateMany({
        where: { busId: bus.id, isActive: true },
        data: { isActive: false, endedAt: new Date() },
      });
      if (body.driverId) {
        await prisma.busAssignment.updateMany({
          where: { driverId: body.driverId, isActive: true },
          data: { isActive: false, endedAt: new Date() },
        });
        await prisma.busAssignment.create({
          data: { busId: bus.id, driverId: body.driverId, isActive: true },
        });
      }
    }

    res.json({ bus });
  }),
);

router.delete(
  '/buses/:id',
  asyncHandler(async (req, res) => {
    await prisma.bus.delete({ where: { id: String(req.params.id) } });
    res.json({ ok: true });
  }),
);

// ============================================================
// ROUTES & MAP-BASED STOP BUILDER
// ============================================================
router.get(
  '/routes',
  asyncHandler(async (_req, res) => {
    const routes = await prisma.route.findMany({
      include: {
        stops: { orderBy: { sequenceOrder: 'asc' } },
        buses: { select: { id: true, busNumber: true, busName: true, isActive: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const mappedRoutes = routes.map((r) => {
      let polyline = r.stops.map((s) => [s.latitude, s.longitude] as [number, number]);
      if (r.polylineJson) {
        try {
          const parsed = JSON.parse(r.polylineJson) as Array<[number, number]>;
          if (Array.isArray(parsed) && parsed.length >= 2) polyline = parsed;
        } catch {
          // ignore
        }
      }
      return { ...r, polyline };
    });
    res.json({ routes: mappedRoutes });
  }),
);

router.post(
  '/routes',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      routeCode: z.string().trim().min(2),
      name: z.string().trim().min(2),
      description: z.string().trim().optional(),
      direction: z.enum(['TO_COLLEGE', 'FROM_COLLEGE', 'LOOP']).default('TO_COLLEGE'),
      colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#155EEF'),
      isActive: z.boolean().default(true),
      busId: z.string().optional(),
    });
    const body = schema.parse(req.body);

    const route = await prisma.route.create({
      data: {
        routeCode: body.routeCode.toUpperCase(),
        name: body.name,
        description: body.description || null,
        direction: body.direction,
        colorHex: body.colorHex,
        isActive: body.isActive,
      },
      include: { stops: true, buses: true },
    });

    if (body.busId) {
      await prisma.bus.update({
        where: { id: body.busId },
        data: { currentRouteId: route.id },
      });
    }

    res.status(201).json({ route });
  }),
);

router.patch(
  '/routes/:id',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      routeCode: z.string().trim().min(2).optional(),
      name: z.string().trim().min(2).optional(),
      description: z.string().trim().nullable().optional(),
      direction: z.enum(['TO_COLLEGE', 'FROM_COLLEGE', 'LOOP']).optional(),
      colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
      isActive: z.boolean().optional(),
    });
    const body = schema.parse(req.body);
    const route = await prisma.route.update({
      where: { id: String(req.params.id) },
      data: {
        ...(body.routeCode ? { routeCode: body.routeCode.toUpperCase() } : {}),
        ...(body.name ? { name: body.name } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.direction ? { direction: body.direction } : {}),
        ...(body.colorHex ? { colorHex: body.colorHex } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
      include: { stops: { orderBy: { sequenceOrder: 'asc' } }, buses: true },
    });
    res.json({ route });
  }),
);

router.put(
  '/routes/:id/stops',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      stops: z.array(
        z.object({
          id: z.string().optional(),
          stopName: z.string().trim().min(1),
          landmark: z.string().trim().nullable().optional(),
          latitude: z.number().min(-90).max(90),
          longitude: z.number().min(-180).max(180),
          expectedOffsetMins: z.coerce.number().int().min(0).max(300).nullable().optional(),
        }),
      ),
    });
    const { stops } = schema.parse(req.body);

    const route = await prisma.route.findUnique({ where: { id: String(req.params.id) } });
    if (!route) throw new AppError(404, 'Route not found.', 'NOT_FOUND');

    // Compute road-based polyline asynchronously
    const polyline = await computeRoutePolyline(
      stops.map((s) => ({ lat: s.latitude, lng: s.longitude })),
    );

    // Preserve IDs of existing stops where possible (so wait requests / boarding events stay linked)
    const existingStops = await prisma.routeStop.findMany({ where: { routeId: route.id } });
    const incomingIds = new Set(stops.filter((s) => s.id).map((s) => s.id!));
    const toDelete = existingStops.filter((e) => !incomingIds.has(e.id));

    await prisma.$transaction(async (tx) => {
      // Shift sequence numbers to avoid unique constraint collisions while reordering
      for (let i = 0; i < existingStops.length; i++) {
        await tx.routeStop.update({
          where: { id: existingStops[i].id },
          data: { sequenceOrder: 1000 + i },
        });
      }

      if (toDelete.length > 0) {
        await tx.routeStop.deleteMany({
          where: { id: { in: toDelete.map((d) => d.id) } },
        });
      }

      for (let idx = 0; idx < stops.length; idx++) {
        const s = stops[idx];
        const seq = idx + 1;
        if (s.id && existingStops.some((e) => e.id === s.id)) {
          await tx.routeStop.update({
            where: { id: s.id },
            data: {
              stopName: s.stopName,
              landmark: s.landmark ?? null,
              latitude: s.latitude,
              longitude: s.longitude,
              sequenceOrder: seq,
              expectedOffsetMins: s.expectedOffsetMins ?? null,
            },
          });
        } else {
          await tx.routeStop.create({
            data: {
              routeId: route.id,
              stopName: s.stopName,
              landmark: s.landmark ?? null,
              latitude: s.latitude,
              longitude: s.longitude,
              sequenceOrder: seq,
              expectedOffsetMins: s.expectedOffsetMins ?? null,
            },
          });
        }
      }

      await tx.route.update({
        where: { id: route.id },
        data: { polylineJson: polyline ? JSON.stringify(polyline) : null },
      });
    });

    const updated = await prisma.route.findUnique({
      where: { id: route.id },
      include: { stops: { orderBy: { sequenceOrder: 'asc' } }, buses: true },
    });

    await broadcastRouteArrivals(route.id, true);

    res.json({
      route: {
        ...updated,
        polyline: updated?.polylineJson ? JSON.parse(updated.polylineJson) : [],
      },
    });
  }),
);

router.delete(
  '/routes/:id',
  asyncHandler(async (req, res) => {
    await prisma.route.delete({ where: { id: String(req.params.id) } });
    res.json({ ok: true });
  }),
);

// ============================================================
// STOPS CATALOG & GEOCODE PROXY
// ============================================================
router.get(
  '/stops',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const routeId = typeof req.query.routeId === 'string' ? req.query.routeId.trim() : '';
    const stops = await prisma.routeStop.findMany({
      where: {
        ...(routeId ? { routeId } : {}),
        ...(q
          ? {
              OR: [
                { stopName: { contains: q, mode: 'insensitive' } },
                { landmark: { contains: q, mode: 'insensitive' } },
                { route: { name: { contains: q, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      include: {
        route: { select: { id: true, routeCode: true, name: true, direction: true, colorHex: true } },
      },
      orderBy: [{ routeId: 'asc' }, { sequenceOrder: 'asc' }],
    });
    res.json({ stops });
  }),
);

router.post(
  '/stops',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      routeId: z.string().min(1),
      stopName: z.string().trim().min(1),
      landmark: z.string().trim().nullable().optional(),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      expectedOffsetMins: z.coerce.number().int().min(0).max(300).nullable().optional(),
    });
    const body = schema.parse(req.body);
    const maxSeq = await prisma.routeStop.aggregate({
      where: { routeId: body.routeId },
      _max: { sequenceOrder: true },
    });
    const stop = await prisma.routeStop.create({
      data: {
        routeId: body.routeId,
        stopName: body.stopName,
        landmark: body.landmark ?? null,
        latitude: body.latitude,
        longitude: body.longitude,
        sequenceOrder: (maxSeq._max.sequenceOrder ?? 0) + 1,
        expectedOffsetMins: body.expectedOffsetMins ?? null,
      },
      include: { route: { select: { id: true, routeCode: true, name: true, colorHex: true } } },
    });
    res.status(201).json({ stop });
  }),
);

router.patch(
  '/stops/:id',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      stopName: z.string().trim().min(1).optional(),
      landmark: z.string().trim().nullable().optional(),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional(),
      expectedOffsetMins: z.coerce.number().int().min(0).max(300).nullable().optional(),
    });
    const body = schema.parse(req.body);
    const stop = await prisma.routeStop.update({
      where: { id: String(req.params.id) },
      data: body,
      include: { route: { select: { id: true, routeCode: true, name: true, colorHex: true } } },
    });
    res.json({ stop });
  }),
);

router.delete(
  '/stops/:id',
  asyncHandler(async (req, res) => {
    const existing = await prisma.routeStop.findUnique({ where: { id: String(req.params.id) } });
    if (!existing) throw new AppError(404, 'Stop not found.', 'NOT_FOUND');
    await prisma.routeStop.delete({ where: { id: String(req.params.id) } });
    // Re-sequence remaining stops
    const remaining = await prisma.routeStop.findMany({
      where: { routeId: existing.routeId },
      orderBy: { sequenceOrder: 'asc' },
    });
    for (let i = 0; i < remaining.length; i++) {
      await prisma.routeStop.update({
        where: { id: remaining[i].id },
        data: { sequenceOrder: i + 1 },
      });
    }
    res.json({ ok: true });
  }),
);

router.get(
  '/geocode',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2) {
      res.json({ results: [] });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=6&q=${encodeURIComponent(q)}`;
      const r = await fetch(url, {
        headers: { 'User-Agent': 'CampusRideCollegeBusTracker/1.0' },
        signal: controller.signal,
      });
      if (!r.ok) {
        res.json({ results: [] });
        return;
      }
      const data = (await r.json()) as Array<{ display_name: string; lat: string; lon: string; type?: string }>;
      res.json({
        results: data.map((d) => ({
          name: d.display_name.split(',')[0],
          displayName: d.display_name,
          lat: parseFloat(d.lat),
          lng: parseFloat(d.lon),
          type: d.type,
        })),
      });
    } catch {
      res.json({ results: [] });
    } finally {
      clearTimeout(timer);
    }
  }),
);

// ============================================================
// ACTIVE TRIPS & WAIT REQUESTS & MAINTENANCE
// ============================================================
router.get(
  '/trips',
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const trips = await prisma.trip.findMany({
      where: status && ['ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED', 'SCHEDULED'].includes(status)
        ? { status: status as 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'CANCELLED' | 'SCHEDULED' }
        : undefined,
      include: {
        bus: { select: { id: true, busNumber: true, busName: true } },
        driver: { select: { id: true, driverName: true, phone: true } },
        route: {
          include: { stops: { orderBy: { sequenceOrder: 'asc' } } },
        },
        _count: { select: { waitRequests: true, locations: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });

    const nowMs = Date.now();
    res.json({
      trips: trips.map((t) => ({
        id: t.id,
        busId: t.busId,
        busNumber: t.bus.busNumber,
        busName: t.bus.busName,
        driverName: t.driver.driverName,
        driverPhone: t.driver.phone,
        routeId: t.routeId,
        routeCode: t.route.routeCode,
        routeName: t.route.name,
        routeColor: t.route.colorHex,
        status: t.status,
        isSimulated: t.isSimulated,
        lat: t.lastLat,
        lng: t.lastLng,
        speedMps: t.lastSpeedMps,
        lastLocationAt: t.lastLocationAt?.toISOString() ?? null,
        gpsAgeSeconds: t.lastLocationAt ? Math.max(0, Math.round((nowMs - t.lastLocationAt.getTime()) / 1000)) : null,
        isGpsStale: t.status === 'ACTIVE' && (!t.lastLocationAt || (nowMs - t.lastLocationAt.getTime()) / 1000 > env.GPS_STALE_SECONDS),
        passedStopSequence: t.passedStopSequence,
        nextStopName: t.route.stops.find((s) => s.sequenceOrder > t.passedStopSequence)?.stopName ?? null,
        waitRequestCount: t._count.waitRequests,
        locationPoints: t._count.locations,
        startedAt: t.startedAt?.toISOString() ?? null,
        endedAt: t.endedAt?.toISOString() ?? null,
      })),
    });
  }),
);

router.post(
  '/trips/:id/end',
  asyncHandler(async (req, res) => {
    stopSimulation(String(req.params.id));
    const trip = await prisma.trip.update({
      where: { id: String(req.params.id) },
      data: { status: 'COMPLETED', endedAt: new Date() },
    });
    await prisma.waitRequest.updateMany({
      where: { tripId: trip.id, status: 'PENDING' },
      data: { status: 'EXPIRED', driverNote: 'Trip ended by administrator.' },
    });
    await broadcastRouteArrivals(trip.routeId, true);
    res.json({ trip });
  }),
);

router.get(
  '/wait-requests',
  asyncHandler(async (req, res) => {
    await expireStaleWaitRequests();
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const requests = await prisma.waitRequest.findMany({
      where: status && ['PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED'].includes(status)
        ? { status: status as 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' }
        : undefined,
      include: {
        bus: { select: { busNumber: true, busName: true } },
        stop: { select: { stopName: true, route: { select: { routeCode: true, name: true } } } },
        student: { select: { studentName: true, registrationNumber: true, department: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ waitRequests: requests });
  }),
);

router.post(
  '/maintenance/prune-gps',
  asyncHandler(async (_req, res) => {
    const deleted = await pruneOldGpsHistory();
    res.json({ deleted, retentionDays: env.GPS_HISTORY_RETENTION_DAYS });
  }),
);

export default router;
