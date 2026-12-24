import type { LocationSource, TripStatus } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { env } from '../config/env.js';
import { computeRouteProgress } from '../lib/geo.js';
import { AppError } from '../lib/errors.js';
import { getArrivalsForStop } from './etaService.js';

export interface GpsUpdateInput {
  tripId: string;
  busId: string;
  lat: number;
  lng: number;
  speedMps?: number | null;
  heading?: number | null;
  accuracyMeters?: number | null;
  source: LocationSource;
  recordedAt?: Date;
}

// Callback registered by Socket.IO layer so services can broadcast cleanly
type BroadcastFn = {
  emitBusLocation: (payload: Record<string, unknown>, routeId: string, busId: string) => void;
  emitTripStatus: (payload: Record<string, unknown>, routeId: string, busId: string) => void;
  emitStopArrivalsUpdated: (stopId: string, routeId: string, payload: unknown) => void;
};

let broadcaster: BroadcastFn | null = null;
export function registerTripBroadcaster(fn: BroadcastFn) {
  broadcaster = fn;
}

// Throttle arrival broadcasts per route so we don't recompute on every single tick simultaneously
const lastRouteBroadcast = new Map<string, number>();

export async function startDriverTrip(driverId: string, isSimulated = false) {
  if (isSimulated && !env.ALLOW_SIMULATION_MODE) {
    throw new AppError(403, 'Simulation mode is disabled on this server.', 'SIMULATION_DISABLED');
  }

  const assignment = await prisma.busAssignment.findFirst({
    where: { driverId, isActive: true },
    include: {
      bus: { include: { currentRoute: { include: { stops: { orderBy: { sequenceOrder: 'asc' } } } } } },
    },
  });

  if (!assignment) {
    throw new AppError(400, 'No active bus is assigned to your driver account.', 'NO_BUS_ASSIGNED');
  }
  if (!assignment.bus.isActive) {
    throw new AppError(400, 'Your assigned bus is currently deactivated by Admin.', 'BUS_INACTIVE');
  }
  if (!assignment.bus.currentRouteId || !assignment.bus.currentRoute) {
    throw new AppError(400, 'No route is assigned to your bus yet. Please contact Admin.', 'NO_ROUTE_ASSIGNED');
  }

  // Return existing active/paused trip if one exists
  const existing = await prisma.trip.findFirst({
    where: {
      busId: assignment.busId,
      status: { in: ['ACTIVE', 'PAUSED'] },
    },
    include: {
      bus: true,
      route: { include: { stops: { orderBy: { sequenceOrder: 'asc' } } } },
      driver: true,
    },
  });
  if (existing) {
    return existing;
  }

  const trip = await prisma.trip.create({
    data: {
      busId: assignment.busId,
      driverId,
      routeId: assignment.bus.currentRouteId,
      status: 'ACTIVE',
      isSimulated,
      startedAt: new Date(),
      passedStopSequence: 0,
      currentStopSequence: assignment.bus.currentRoute.stops[0]?.sequenceOrder ?? 1,
    },
    include: {
      bus: true,
      route: { include: { stops: { orderBy: { sequenceOrder: 'asc' } } } },
      driver: true,
    },
  });

  broadcaster?.emitTripStatus(
    {
      tripId: trip.id,
      busId: trip.busId,
      busNumber: trip.bus.busNumber,
      busName: trip.bus.busName,
      routeId: trip.routeId,
      status: trip.status,
      isSimulated: trip.isSimulated,
      startedAt: trip.startedAt,
    },
    trip.routeId,
    trip.busId,
  );

  await broadcastRouteArrivals(trip.routeId, true);
  return trip;
}

export async function updateTripStatusForDriver(
  driverId: string,
  tripId: string,
  nextStatus: Extract<TripStatus, 'ACTIVE' | 'PAUSED' | 'COMPLETED'>,
) {
  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    include: { bus: true, route: true, driver: true },
  });
  if (!trip) throw new AppError(404, 'Trip not found.', 'NOT_FOUND');
  if (trip.driverId !== driverId) {
    throw new AppError(403, 'You can only manage trips assigned to your account.', 'FORBIDDEN');
  }
  if (trip.status === 'COMPLETED' || trip.status === 'CANCELLED') {
    throw new AppError(400, 'This trip has already ended.', 'TRIP_ENDED');
  }

  const data: Record<string, unknown> = { status: nextStatus };
  if (nextStatus === 'PAUSED') data.pausedAt = new Date();
  if (nextStatus === 'ACTIVE') data.pausedAt = null;
  if (nextStatus === 'COMPLETED') data.endedAt = new Date();

  const updated = await prisma.trip.update({
    where: { id: tripId },
    data,
    include: {
      bus: true,
      route: { include: { stops: { orderBy: { sequenceOrder: 'asc' } } } },
      driver: true,
    },
  });

  if (nextStatus === 'COMPLETED') {
    // Expire any pending wait requests for this ended trip
    await prisma.waitRequest.updateMany({
      where: { tripId: trip.id, status: 'PENDING' },
      data: { status: 'EXPIRED', driverNote: 'Trip ended before driver responded.' },
    });
  }

  broadcaster?.emitTripStatus(
    {
      tripId: updated.id,
      busId: updated.busId,
      busNumber: updated.bus.busNumber,
      busName: updated.bus.busName,
      routeId: updated.routeId,
      status: updated.status,
      isSimulated: updated.isSimulated,
      endedAt: updated.endedAt,
    },
    updated.routeId,
    updated.busId,
  );

  await broadcastRouteArrivals(updated.routeId, true);
  return updated;
}

export async function recordGpsUpdate(input: GpsUpdateInput) {
  const trip = await prisma.trip.findUnique({
    where: { id: input.tripId },
    include: {
      bus: true,
      route: { include: { stops: { orderBy: { sequenceOrder: 'asc' } } } },
      driver: true,
    },
  });

  if (!trip) throw new AppError(404, 'Trip not found.', 'NOT_FOUND');
  if (trip.busId !== input.busId) {
    throw new AppError(403, 'Bus ID does not match active trip.', 'FORBIDDEN');
  }
  if (trip.status !== 'ACTIVE') {
    throw new AppError(409, `Cannot accept GPS updates while trip is ${trip.status}.`, 'TRIP_NOT_ACTIVE');
  }

  const recordedAt = input.recordedAt ?? new Date();
  const stops = trip.route.stops;
  const progress = computeRouteProgress(
    { lat: input.lat, lng: input.lng },
    stops,
    trip.passedStopSequence,
  );

  let passedStopSequence = trip.passedStopSequence;
  let currentStopSequence = trip.currentStopSequence;
  let nextStopName: string | null = null;
  let stopsRemaining: number | null = null;

  if (progress) {
    if (progress.passedStopIndex >= 0 && stops[progress.passedStopIndex]) {
      passedStopSequence = Math.max(
        passedStopSequence,
        stops[progress.passedStopIndex].sequenceOrder,
      );
    }
    const nextStop = stops[progress.nextStopIndex];
    if (nextStop) {
      currentStopSequence = nextStop.sequenceOrder;
      nextStopName = nextStop.stopName;
      stopsRemaining = Math.max(0, stops.length - 1 - progress.passedStopIndex);
    }
  }

  // Persist location history + latest trip state atomically
  const [updatedTrip] = await prisma.$transaction([
    prisma.trip.update({
      where: { id: trip.id },
      data: {
        lastLat: input.lat,
        lastLng: input.lng,
        lastSpeedMps: input.speedMps ?? null,
        lastHeading: input.heading ?? null,
        lastAccuracyMeters: input.accuracyMeters ?? null,
        lastLocationAt: recordedAt,
        lastSource: input.source,
        passedStopSequence,
        currentStopSequence,
        isSimulated: input.source === 'SIMULATED' ? true : trip.isSimulated,
      },
    }),
    prisma.busLocation.create({
      data: {
        tripId: trip.id,
        busId: trip.busId,
        latitude: input.lat,
        longitude: input.lng,
        speedMps: input.speedMps ?? null,
        heading: input.heading ?? null,
        accuracyMeters: input.accuracyMeters ?? null,
        source: input.source,
        recordedAt,
      },
    }),
  ]);

  const payload = {
    tripId: updatedTrip.id,
    busId: updatedTrip.busId,
    busNumber: trip.bus.busNumber,
    busName: trip.bus.busName,
    routeId: trip.routeId,
    routeCode: trip.route.routeCode,
    routeName: trip.route.name,
    routeDirection: trip.route.direction,
    routeColor: trip.route.colorHex,
    driverName: trip.driver.driverName,
    lat: input.lat,
    lng: input.lng,
    speedMps: input.speedMps ?? null,
    heading: input.heading ?? null,
    accuracyMeters: input.accuracyMeters ?? null,
    source: input.source,
    isSimulated: updatedTrip.isSimulated,
    recordedAt: recordedAt.toISOString(),
    passedStopSequence,
    currentStopSequence,
    nextStopName,
    stopsRemaining,
    status: updatedTrip.status,
  };

  broadcaster?.emitBusLocation(payload, trip.routeId, trip.busId);

  // If a stop was just passed, immediately broadcast updated arrivals so UI promotes next bus
  const stopPassedChanged = passedStopSequence > trip.passedStopSequence;
  await broadcastRouteArrivals(trip.routeId, stopPassedChanged);

  return payload;
}

export async function broadcastRouteArrivals(routeId: string, force = false) {
  if (!broadcaster) return;
  const now = Date.now();
  const prev = lastRouteBroadcast.get(routeId) ?? 0;
  if (!force && now - prev < 4000) return;
  lastRouteBroadcast.set(routeId, now);

  const stops = await prisma.routeStop.findMany({
    where: { routeId },
    select: { id: true },
  });

  await Promise.all(
    stops.map(async (s) => {
      const arrivals = await getArrivalsForStop(s.id);
      if (arrivals) {
        broadcaster?.emitStopArrivalsUpdated(s.id, routeId, arrivals);
      }
    }),
  );
}

/**
 * GPS History retention cleanup to prevent keeping unnecessary location history indefinitely.
 */
export async function pruneOldGpsHistory(): Promise<number> {
  const cutoff = new Date(Date.now() - env.GPS_HISTORY_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const result = await prisma.busLocation.deleteMany({
    where: { recordedAt: { lt: cutoff } },
  });
  return result.count;
}
