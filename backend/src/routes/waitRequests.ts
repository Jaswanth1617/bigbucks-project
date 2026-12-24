import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { AppError, asyncHandler } from '../lib/errors.js';
import { authenticate, authorizeRoles, type AuthenticatedRequest } from '../middleware/auth.js';
import {
  checkWaitRequestEligibility,
  createWaitRequest,
  expireStaleWaitRequests,
} from '../services/waitRequestService.js';

const router = Router();

router.use(authenticate, authorizeRoles('STUDENT'));

const coordsSchema = z.object({
  stopId: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

router.post(
  '/eligibility',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = coordsSchema.parse(req.body);
    if (!req.user!.studentId) throw new AppError(403, 'Student profile not found.', 'FORBIDDEN');

    const result = await checkWaitRequestEligibility(
      req.user!.studentId,
      body.stopId,
      body.lat,
      body.lng,
    );
    res.json(result);
  }),
);

router.post(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const body = coordsSchema.parse(req.body);
    if (!req.user!.studentId) throw new AppError(403, 'Student profile not found.', 'FORBIDDEN');

    const created = await createWaitRequest(
      req.user!.studentId,
      req.user!.userId,
      body.stopId,
      body.lat,
      body.lng,
    );
    res.status(201).json({ waitRequest: created });
  }),
);

router.get(
  '/mine',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    if (!req.user!.studentId) throw new AppError(403, 'Student profile not found.', 'FORBIDDEN');
    await expireStaleWaitRequests();

    const requests = await prisma.waitRequest.findMany({
      where: { studentId: req.user!.studentId },
      include: {
        bus: { select: { id: true, busNumber: true, busName: true } },
        stop: { select: { id: true, stopName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 15,
    });

    res.json({
      waitRequests: requests.map((r) => ({
        id: r.id,
        tripId: r.tripId,
        busId: r.busId,
        busNumber: r.bus.busNumber,
        busName: r.bus.busName,
        stopId: r.stopId,
        stopName: r.stop.stopName,
        status: r.status,
        studentWalkEtaSecs: r.studentWalkEtaSecs,
        busEtaAtRequestSecs: r.busEtaAtRequestSecs,
        requestedWaitSeconds: r.requestedWaitSeconds,
        driverNote: r.driverNote,
        respondedAt: r.respondedAt?.toISOString() ?? null,
        expiresAt: r.expiresAt.toISOString(),
        createdAt: r.createdAt.toISOString(),
      })),
    });
  }),
);

export default router;
