import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { AppError, asyncHandler } from '../lib/errors.js';
import { authenticate, authorizeRoles, type AuthenticatedRequest } from '../middleware/auth.js';
import {
  recordGpsUpdate,
  startDriverTrip,
  updateTripStatusForDriver,
} from '../services/tripService.js';
import {
  expireStaleWaitRequests,
  respondToWaitRequest,
} from '../services/waitRequestService.js';
import {
  isSimulationRunning,
  startSimulationForTrip,
  stopSimulation,
} from '../services/simulatorService.js';
import { ensureRoutePolyline, estimateDrivingEta } from '../services/routing/index.js';
import { env } from '../config/env.js';

const router = Router();

router.use(authenticate, authorizeRoles('DRIVER'));

router.get(
  '/dashboard',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const driverId = req.user!.driverId;
    if (!driverId) throw new AppError(403, 'Driver profile not found.', 'FORBIDDEN');

    await expireStaleWaitRequests();

    const assignment = await prisma.busAssignment.findFirst({
      where: { driverId, isActive: true },
      include: {
        bus: {
          include: {
            currentRoute: {
              include: { stops: { orderBy: { sequenceOrder: 'asc' } } },
            },
          },
        },
      },
    });

    if (!assignment) {
      res.json({
        assigned: false,
        bus: null,
        route: null,
        activeTrip: null,
        waitRequests: [],
        allowSimulationMode: env.ALLOW_SIMULATION_MODE,
        gpsStaleSeconds: env.GPS_STALE_SECONDS,
      });
      return;
    }

    const activeTrip = await prisma.trip.findFirst({
      where: {
        busId: assignment.busId,
        driverId,
        status: { in: ['ACTIVE', 'PAUSED'] },
      },
      include: {
        route: { include: { stops: { orderBy: { sequenceOrder: 'asc' } } } },
      },
      orderBy: { startedAt: 'desc' },
    });

    let nextStop: { id: string; stopName: string; sequenceOrder: number; latitude: number; longitude: number } | null = null;
    let nextStopEtaSeconds: number | null = null;
    let stopsRemaining = assignment.bus.currentRoute?.stops.length ?? 0;

    if (activeTrip) {
      const stops = activeTrip.route.stops;
      nextStop = stops.find((s) => s.sequenceOrder > activeTrip.passedStopSequence) ?? null;
      stopsRemaining = stops.filter((s) => s.sequenceOrder > activeTrip.passedStopSequence).length;

      if (nextStop && activeTrip.lastLat !== null && activeTrip.lastLng !== null) {
        const est = await estimateDrivingEta(
          { lat: activeTrip.lastLat, lng: activeTrip.lastLng },
          { lat: nextStop.latitude, lng: nextStop.longitude },
          { currentSpeedMps: activeTrip.lastSpeedMps },
        );
        nextStopEtaSeconds = est.durationSeconds;
      }
    }

    const waitRequests = activeTrip
      ? await prisma.waitRequest.findMany({
          where: {
            tripId: activeTrip.id,
            status: { in: ['PENDING', 'ACCEPTED', 'DECLINED'] },
          },
          include: {
            stop: { select: { id: true, stopName: true } },
            bus: { select: { busNumber: true, busName: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 15,
        })
      : [];

    const route = assignment.bus.currentRoute;

    res.json({
      assigned: true,
      bus: {
        id: assignment.bus.id,
        busNumber: assignment.bus.busNumber,
        busName: assignment.bus.busName,
        registrationPlate: assignment.bus.registrationPlate,
        capacity: assignment.bus.capacity,
        isActive: assignment.bus.isActive,
      },
      route: route
        ? {
            id: route.id,
            routeCode: route.routeCode,
            name: route.name,
            direction: route.direction,
            colorHex: route.colorHex,
            polyline: await ensureRoutePolyline(route),
            stops: route.stops,
          }
        : null,
      activeTrip: activeTrip
        ? {
            id: activeTrip.id,
            status: activeTrip.status,
            isSimulated: activeTrip.isSimulated,
            simulationRunning: isSimulationRunning(activeTrip.id),
            startedAt: activeTrip.startedAt?.toISOString() ?? null,
            lastLat: activeTrip.lastLat,
            lastLng: activeTrip.lastLng,
            lastSpeedMps: activeTrip.lastSpeedMps,
            lastHeading: activeTrip.lastHeading,
            lastAccuracyMeters: activeTrip.lastAccuracyMeters,
            lastLocationAt: activeTrip.lastLocationAt?.toISOString() ?? null,
            lastSource: activeTrip.lastSource,
            passedStopSequence: activeTrip.passedStopSequence,
            nextStop,
            nextStopEtaSeconds,
            stopsRemaining,
          }
        : null,
      waitRequests: waitRequests.map((w) => ({
        id: w.id,
        tripId: w.tripId,
        busId: w.busId,
        busNumber: w.bus.busNumber,
        busName: w.bus.busName,
        stopId: w.stopId,
        stopName: w.stop.stopName,
        status: w.status,
        studentWalkEtaSecs: w.studentWalkEtaSecs,
        busEtaAtRequestSecs: w.busEtaAtRequestSecs,
        requestedWaitSeconds: w.requestedWaitSeconds,
        driverNote: w.driverNote,
        expiresAt: w.expiresAt.toISOString(),
        createdAt: w.createdAt.toISOString(),
      })),
      allowSimulationMode: env.ALLOW_SIMULATION_MODE,
      gpsStaleSeconds: env.GPS_STALE_SECONDS,
    });
  }),
);

router.post(
  '/trips/start',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const isSimulated = req.body?.isSimulated === true;
    const trip = await startDriverTrip(req.user!.driverId!, isSimulated);
    // If driver starts real live GPS on a bus that had a demo simulation running, stop the simulation immediately
    if (!isSimulated) {
      stopSimulation(trip.id);
      if (trip.isSimulated) {
        await prisma.trip.update({
          where: { id: trip.id },
          data: { isSimulated: false },
        });
        trip.isSimulated = false;
      }
    }
    res.status(201).json({ trip });
  }),
);

router.post(
  '/trips/:id/pause',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    stopSimulation(String(req.params.id));
    const trip = await updateTripStatusForDriver(req.user!.driverId!, String(req.params.id), 'PAUSED');
    res.json({ trip });
  }),
);

router.post(
  '/trips/:id/resume',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const trip = await updateTripStatusForDriver(req.user!.driverId!, String(req.params.id), 'ACTIVE');
    res.json({ trip });
  }),
);

router.post(
  '/trips/:id/end',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    stopSimulation(String(req.params.id));
    const trip = await updateTripStatusForDriver(req.user!.driverId!, String(req.params.id), 'COMPLETED');
    res.json({ trip });
  }),
);

router.post(
  '/trips/:id/location',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      speedMps: z.number().min(0).max(60).nullable().optional(),
      heading: z.number().min(0).max(360).nullable().optional(),
      accuracyMeters: z.number().min(0).max(5000).nullable().optional(),
      source: z.enum(['GPS', 'SIMULATED']).default('GPS'),
    });
    const body = schema.parse(req.body);

    const trip = await prisma.trip.findUnique({ where: { id: String(req.params.id) } });
    if (!trip || trip.driverId !== req.user!.driverId) {
      throw new AppError(403, 'Trip not found or not assigned to you.', 'FORBIDDEN');
    }

    const updated = await recordGpsUpdate({
      tripId: trip.id,
      busId: trip.busId,
      ...body,
    });
    res.json({ location: updated });
  }),
);

router.post(
  '/trips/:id/simulate/start',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      speedKmh: z.number().min(15).max(70).optional(),
      startProgressFraction: z.number().min(0).max(0.9).optional(),
    });
    const body = schema.parse(req.body ?? {});

    const trip = await prisma.trip.findUnique({ where: { id: String(req.params.id) } });
    if (!trip || trip.driverId !== req.user!.driverId) {
      throw new AppError(403, 'Trip not found or not assigned to you.', 'FORBIDDEN');
    }
    const result = await startSimulationForTrip(trip.id, body);
    res.json(result);
  }),
);

router.post(
  '/trips/:id/simulate/stop',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const trip = await prisma.trip.findUnique({ where: { id: String(req.params.id) } });
    if (!trip || trip.driverId !== req.user!.driverId) {
      throw new AppError(403, 'Trip not found or not assigned to you.', 'FORBIDDEN');
    }
    const stopped = stopSimulation(trip.id);
    res.json({ stopped });
  }),
);

router.post(
  '/wait-requests/:id/respond',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      action: z.enum(['ACCEPT', 'DECLINE']),
      note: z.string().max(240).optional(),
    });
    const body = schema.parse(req.body);
    const result = await respondToWaitRequest(req.user!.driverId!, String(req.params.id), body.action, body.note);
    res.json({ waitRequest: result });
  }),
);

export default router;
