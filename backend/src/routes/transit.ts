import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { AppError, asyncHandler } from '../lib/errors.js';
import { authenticate, authorizeRoles, type AuthenticatedRequest } from '../middleware/auth.js';
import { haversineMeters } from '../lib/geo.js';
import { getArrivalsForStop } from '../services/etaService.js';
import { computeCatchUpPlan } from '../services/catchUpService.js';
import { ensureRoutePolyline, getActiveProviderMetadata } from '../services/routing/index.js';
import { env } from '../config/env.js';

const router = Router();

router.use(authenticate, authorizeRoles('STUDENT', 'TEACHER', 'ADMIN', 'DRIVER'));

router.get('/config', (_req, res) => {
  res.json({
    routing: getActiveProviderMetadata(),
    gpsStaleSeconds: env.GPS_STALE_SECONDS,
    waitRequestExpirySeconds: env.WAIT_REQUEST_EXPIRY_SECONDS,
    waitRequestMaxWalkSeconds: env.WAIT_REQUEST_MAX_WALK_SECONDS,
    waitRequestMaxBusEtaSeconds: env.WAIT_REQUEST_MAX_BUS_ETA_SECONDS,
    allowSimulationMode: env.ALLOW_SIMULATION_MODE,
  });
});

router.get(
  '/stops',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const lat = typeof req.query.lat === 'string' ? Number(req.query.lat) : NaN;
    const lng = typeof req.query.lng === 'string' ? Number(req.query.lng) : NaN;
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);

    const stops = await prisma.routeStop.findMany({
      where: {
        route: { isActive: true },
        ...(q
          ? {
              OR: [
                { stopName: { contains: q, mode: 'insensitive' } },
                { landmark: { contains: q, mode: 'insensitive' } },
                { route: { name: { contains: q, mode: 'insensitive' } } },
                { route: { routeCode: { contains: q, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      include: {
        route: {
          select: {
            id: true,
            routeCode: true,
            name: true,
            direction: true,
            colorHex: true,
          },
        },
      },
      orderBy: [{ routeId: 'asc' }, { sequenceOrder: 'asc' }],
    });

    const mapped = stops.map((s) => ({
      id: s.id,
      stopName: s.stopName,
      landmark: s.landmark,
      latitude: s.latitude,
      longitude: s.longitude,
      sequenceOrder: s.sequenceOrder,
      expectedOffsetMins: s.expectedOffsetMins,
      routeId: s.routeId,
      routeCode: s.route.routeCode,
      routeName: s.route.name,
      routeDirection: s.route.direction,
      routeColor: s.route.colorHex,
      distanceMeters: hasCoords
        ? Math.round(haversineMeters({ lat, lng }, { lat: s.latitude, lng: s.longitude }))
        : null,
    }));

    if (hasCoords) {
      mapped.sort((a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity));
    }

    res.json({ stops: mapped });
  }),
);

router.get(
  '/routes',
  asyncHandler(async (_req, res) => {
    const routes = await prisma.route.findMany({
      where: { isActive: true },
      include: {
        stops: { orderBy: { sequenceOrder: 'asc' } },
        buses: {
          where: { isActive: true },
          select: { id: true, busNumber: true, busName: true, capacity: true },
        },
      },
      orderBy: { routeCode: 'asc' },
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
      return {
        id: r.id,
        routeCode: r.routeCode,
        name: r.name,
        description: r.description,
        direction: r.direction,
        colorHex: r.colorHex,
        hasRoadPolyline: Boolean(r.polylineJson),
        polyline,
        stops: r.stops,
        buses: r.buses,
      };
    });

    res.json({ routes: mappedRoutes });
  }),
);

// On-demand road polyline computation & caching when a user selects any route
router.get(
  '/routes/:routeId/polyline',
  asyncHandler(async (req, res) => {
    const route = await prisma.route.findUnique({
      where: { id: String(req.params.routeId) },
      include: { stops: { orderBy: { sequenceOrder: 'asc' } } },
    });
    if (!route) throw new AppError(404, 'Route not found.', 'NOT_FOUND');
    const polyline = await ensureRoutePolyline(route);
    res.json({ routeId: route.id, polyline });
  }),
);

router.get(
  '/buses/live',
  asyncHandler(async (_req, res) => {
    const trips = await prisma.trip.findMany({
      where: { status: { in: ['ACTIVE', 'PAUSED'] } },
      include: {
        bus: true,
        driver: { select: { driverName: true } },
        route: {
          include: { stops: { orderBy: { sequenceOrder: 'asc' } } },
        },
      },
      orderBy: { startedAt: 'desc' },
    });

    const nowMs = Date.now();
    const buses = trips.map((t) => {
      const gpsAgeSeconds = t.lastLocationAt
        ? Math.max(0, Math.round((nowMs - t.lastLocationAt.getTime()) / 1000))
        : null;
      const isGpsStale = gpsAgeSeconds === null || gpsAgeSeconds > env.GPS_STALE_SECONDS;
      const nextStop = t.route.stops.find((s) => s.sequenceOrder > t.passedStopSequence) ?? null;

      return {
        tripId: t.id,
        busId: t.busId,
        busNumber: t.bus.busNumber,
        busName: t.bus.busName,
        routeId: t.routeId,
        routeCode: t.route.routeCode,
        routeName: t.route.name,
        routeDirection: t.route.direction,
        routeColor: t.route.colorHex,
        driverName: t.driver.driverName,
        status: t.status,
        isSimulated: t.isSimulated,
        lat: t.lastLat,
        lng: t.lastLng,
        speedMps: t.lastSpeedMps,
        heading: t.lastHeading,
        accuracyMeters: t.lastAccuracyMeters,
        lastLocationAt: t.lastLocationAt?.toISOString() ?? null,
        gpsAgeSeconds,
        isGpsStale,
        passedStopSequence: t.passedStopSequence,
        nextStopName: nextStop?.stopName ?? null,
        startedAt: t.startedAt?.toISOString() ?? null,
      };
    });

    res.json({ buses, gpsStaleSeconds: env.GPS_STALE_SECONDS });
  }),
);

router.get(
  '/stops/:stopId/arrivals',
  authorizeRoles('STUDENT', 'TEACHER', 'ADMIN'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const arrivals = await getArrivalsForStop(String(req.params.stopId), req.user!.userId);
    if (!arrivals) throw new AppError(404, 'Bus stop not found.', 'STOP_NOT_FOUND');
    res.json(arrivals);
  }),
);

// Smart catch-up navigation: compares student live ETA vs bus ETA across ALL upcoming boarding points
// and returns ONLY the walking navigation polyline from student live location -> best reachable stop.
router.post(
  '/catch-up-plan',
  authorizeRoles('STUDENT', 'TEACHER', 'ADMIN'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const stopId = typeof req.body?.stopId === 'string' ? req.body.stopId : '';
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    const tripId = typeof req.body?.tripId === 'string' && req.body.tripId ? req.body.tripId : undefined;
    if (!stopId || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      throw new AppError(400, 'stopId, lat, and lng are required.', 'VALIDATION_ERROR');
    }

    const plan = await computeCatchUpPlan({
      stopId,
      studentLat: lat,
      studentLng: lng,
      tripId,
      userId: req.user!.userId,
    });
    if (!plan) throw new AppError(404, 'Boarding stop not found.', 'STOP_NOT_FOUND');
    res.json(plan);
  }),
);

router.post(
  '/stops/:stopId/missed',
  authorizeRoles('STUDENT', 'TEACHER'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const tripId = typeof req.body?.tripId === 'string' ? req.body.tripId : '';
    if (!tripId) throw new AppError(400, 'tripId is required.', 'VALIDATION_ERROR');

    await prisma.boardingEvent.upsert({
      where: {
        userId_tripId_stopId_eventType: {
          userId: req.user!.userId,
          tripId,
          stopId: String(req.params.stopId),
          eventType: 'MISSED',
        },
      },
      update: {},
      create: {
        userId: req.user!.userId,
        tripId,
        stopId: String(req.params.stopId),
        eventType: 'MISSED',
      },
    });

    const updated = await getArrivalsForStop(String(req.params.stopId), req.user!.userId);
    res.json(updated);
  }),
);

router.delete(
  '/stops/:stopId/missed/:tripId',
  authorizeRoles('STUDENT', 'TEACHER'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await prisma.boardingEvent.deleteMany({
      where: {
        userId: req.user!.userId,
        tripId: String(req.params.tripId),
        stopId: String(req.params.stopId),
        eventType: 'MISSED',
      },
    });

    const updated = await getArrivalsForStop(String(req.params.stopId), req.user!.userId);
    res.json(updated);
  }),
);

export default router;
