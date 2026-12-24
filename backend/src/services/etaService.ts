import { prisma } from '../lib/prisma.js';
import { env } from '../config/env.js';
import { angleDiffDegrees, computeRouteProgress, haversineMeters } from '../lib/geo.js';
import { estimateDrivingEta, type RouteEtaSource } from './routing/index.js';

export type BusArrivalStatus =
  | 'APPROACHING'
  | 'ARRIVING_NOW'
  | 'PASSED'
  | 'MISSED'
  | 'GPS_STALE'
  | 'GPS_UNAVAILABLE'
  | 'WRONG_DIRECTION'
  | 'PAUSED';

export interface EvaluatedBusArrival {
  tripId: string;
  busId: string;
  busNumber: string;
  busName: string;
  routeId: string;
  routeCode: string;
  routeName: string;
  routeDirection: string;
  routeColor: string;
  driverName: string;
  targetStopId: string;
  targetStopName: string;
  status: BusArrivalStatus;
  isEligible: boolean;
  isFirstArriving: boolean;
  isSimulated: boolean;
  etaSeconds: number | null;
  etaLabel: string;
  etaSource: RouteEtaSource;
  trafficAware: boolean;
  distanceRemainingMeters: number | null;
  currentLat: number | null;
  currentLng: number | null;
  speedMps: number | null;
  heading: number | null;
  accuracyMeters: number | null;
  lastLocationAt: string | null;
  gpsAgeSeconds: number | null;
  nextStopName: string | null;
  stopsAway: number | null;
  tripStatus: string;
}

export function formatEtaLabel(status: BusArrivalStatus, etaSeconds: number | null): string {
  switch (status) {
    case 'PASSED':
      return 'Passed';
    case 'MISSED':
      return 'Missed';
    case 'GPS_UNAVAILABLE':
      return 'GPS unavailable';
    case 'GPS_STALE':
      return 'Location stale';
    case 'WRONG_DIRECTION':
      return 'Opposite direction';
    case 'PAUSED':
      return 'Trip paused';
    default:
      break;
  }
  if (etaSeconds === null) return 'ETA unavailable';
  if (etaSeconds <= 35) return 'Arriving now';
  const mins = Math.max(1, Math.round(etaSeconds / 60));
  return mins === 1 ? '1 min away' : `${mins} mins away`;
}

export interface TripEvalInput {
  id: string;
  busId: string;
  routeId: string;
  status: string;
  isSimulated: boolean;
  lastLat: number | null;
  lastLng: number | null;
  lastSpeedMps: number | null;
  lastHeading: number | null;
  lastAccuracyMeters: number | null;
  lastLocationAt: Date | null;
  passedStopSequence: number;
  bus: { busNumber: string; busName: string; isActive: boolean };
  driver: { driverName: string };
  route: {
    id: string;
    routeCode: string;
    name: string;
    direction: string;
    colorHex: string;
    stops: Array<{
      id: string;
      stopName: string;
      latitude: number;
      longitude: number;
      sequenceOrder: number;
    }>;
  };
}

/**
 * Pure/testable evaluation of a single trip relative to a target stop.
 * Used by both live APIs and automated unit tests.
 */
export async function evaluateTripForStop(
  trip: TripEvalInput,
  targetStop: { id: string; routeId: string; stopName: string; sequenceOrder: number; latitude: number; longitude: number },
  options?: {
    nowMs?: number;
    staleSeconds?: number;
    missedTripIds?: Set<string>;
    skipNetwork?: boolean;
  },
): Promise<EvaluatedBusArrival | null> {
  // Only evaluate trips on the SAME route (prevents opposite-direction routes sharing stop names from matching)
  if (trip.routeId !== targetStop.routeId) return null;
  if (!trip.bus.isActive) return null;

  const stops = [...trip.route.stops].sort((a, b) => a.sequenceOrder - b.sequenceOrder);
  const targetIdx = stops.findIndex((s) => s.id === targetStop.id);
  if (targetIdx === -1) return null;

  const nowMs = options?.nowMs ?? Date.now();
  const staleSeconds = options?.staleSeconds ?? env.GPS_STALE_SECONDS;

  const gpsAgeSeconds = trip.lastLocationAt
    ? Math.max(0, Math.round((nowMs - trip.lastLocationAt.getTime()) / 1000))
    : null;

  const base: Omit<EvaluatedBusArrival, 'status' | 'isEligible' | 'etaSeconds' | 'etaLabel' | 'etaSource' | 'trafficAware' | 'distanceRemainingMeters' | 'nextStopName' | 'stopsAway'> = {
    tripId: trip.id,
    busId: trip.busId,
    busNumber: trip.bus.busNumber,
    busName: trip.bus.busName,
    routeId: trip.route.id,
    routeCode: trip.route.routeCode,
    routeName: trip.route.name,
    routeDirection: trip.route.direction,
    routeColor: trip.route.colorHex,
    driverName: trip.driver.driverName,
    targetStopId: targetStop.id,
    targetStopName: targetStop.stopName,
    isFirstArriving: false,
    isSimulated: trip.isSimulated,
    currentLat: trip.lastLat,
    currentLng: trip.lastLng,
    speedMps: trip.lastSpeedMps,
    heading: trip.lastHeading,
    accuracyMeters: trip.lastAccuracyMeters,
    lastLocationAt: trip.lastLocationAt ? trip.lastLocationAt.toISOString() : null,
    gpsAgeSeconds,
    tripStatus: trip.status,
  };

  // Manual "I missed this bus"
  if (options?.missedTripIds?.has(trip.id)) {
    return {
      ...base,
      status: 'MISSED',
      isEligible: false,
      etaSeconds: null,
      etaLabel: formatEtaLabel('MISSED', null),
      etaSource: 'UNAVAILABLE',
      trafficAware: false,
      distanceRemainingMeters: null,
      nextStopName: null,
      stopsAway: null,
    };
  }

  // Trip paused
  if (trip.status === 'PAUSED') {
    return {
      ...base,
      status: 'PAUSED',
      isEligible: false,
      etaSeconds: null,
      etaLabel: formatEtaLabel('PAUSED', null),
      etaSource: 'UNAVAILABLE',
      trafficAware: false,
      distanceRemainingMeters: null,
      nextStopName: null,
      stopsAway: null,
    };
  }

  // Check monotonic passed sequence
  if (trip.passedStopSequence >= targetStop.sequenceOrder) {
    return {
      ...base,
      status: 'PASSED',
      isEligible: false,
      etaSeconds: null,
      etaLabel: formatEtaLabel('PASSED', null),
      etaSource: 'UNAVAILABLE',
      trafficAware: false,
      distanceRemainingMeters: 0,
      nextStopName: null,
      stopsAway: 0,
    };
  }

  // No GPS coordinates yet
  if (trip.lastLat === null || trip.lastLng === null || !trip.lastLocationAt) {
    return {
      ...base,
      status: 'GPS_UNAVAILABLE',
      isEligible: false,
      etaSeconds: null,
      etaLabel: formatEtaLabel('GPS_UNAVAILABLE', null),
      etaSource: 'UNAVAILABLE',
      trafficAware: false,
      distanceRemainingMeters: null,
      nextStopName: stops[0]?.stopName ?? null,
      stopsAway: null,
    };
  }

  // Stale GPS check — never fabricate ETA for stale coordinates
  if (gpsAgeSeconds !== null && gpsAgeSeconds > staleSeconds) {
    return {
      ...base,
      status: 'GPS_STALE',
      isEligible: false,
      etaSeconds: null,
      etaLabel: formatEtaLabel('GPS_STALE', null),
      etaSource: 'UNAVAILABLE',
      trafficAware: false,
      distanceRemainingMeters: null,
      nextStopName: null,
      stopsAway: null,
    };
  }

  const busPos = { lat: trip.lastLat, lng: trip.lastLng };
  const progress = computeRouteProgress(busPos, stops, trip.passedStopSequence);

  if (progress) {
    // Check direction of travel if bus is actively moving and heading is known
    const moving = (trip.lastSpeedMps ?? 0) >= 1.5;
    if (moving && typeof trip.lastHeading === 'number' && !Number.isNaN(trip.lastHeading)) {
      const headingDiff = angleDiffDegrees(trip.lastHeading, progress.segmentBearing);
      if (headingDiff > 110) {
        return {
          ...base,
          status: 'WRONG_DIRECTION',
          isEligible: false,
          etaSeconds: null,
          etaLabel: formatEtaLabel('WRONG_DIRECTION', null),
          etaSource: 'UNAVAILABLE',
          trafficAware: false,
          distanceRemainingMeters: null,
          nextStopName: null,
          stopsAway: null,
        };
      }
    }

    // Check if bus has already passed the target stop geometrically
    if (progress.passedStopIndex >= targetIdx) {
      return {
        ...base,
        status: 'PASSED',
        isEligible: false,
        etaSeconds: null,
        etaLabel: formatEtaLabel('PASSED', null),
        etaSource: 'UNAVAILABLE',
        trafficAware: false,
        distanceRemainingMeters: 0,
        nextStopName: stops[progress.nextStopIndex]?.stopName ?? null,
        stopsAway: 0,
      };
    }

    const straightToStop = haversineMeters(busPos, {
      lat: targetStop.latitude,
      lng: targetStop.longitude,
    });
    const routeDistance = progress.distanceToTargetAlongRoute(targetIdx);
    const estimate = await estimateDrivingEta(
      busPos,
      { lat: targetStop.latitude, lng: targetStop.longitude },
      {
        currentSpeedMps: trip.lastSpeedMps,
        routeDistanceMeters: routeDistance,
        skipNetwork: options?.skipNetwork,
      },
    );

    const status: BusArrivalStatus =
      estimate.durationSeconds <= 35 || straightToStop <= 90 ? 'ARRIVING_NOW' : 'APPROACHING';

    const stopsAway = Math.max(0, targetIdx - progress.passedStopIndex);

    return {
      ...base,
      status,
      isEligible: true,
      etaSeconds: estimate.durationSeconds,
      etaLabel: formatEtaLabel(status, estimate.durationSeconds),
      etaSource: estimate.source,
      trafficAware: estimate.trafficAware,
      distanceRemainingMeters: estimate.distanceMeters,
      nextStopName: stops[progress.nextStopIndex]?.stopName ?? null,
      stopsAway,
    };
  }

  // Fallback for single-stop route (edge case)
  const estimate = await estimateDrivingEta(
    busPos,
    { lat: targetStop.latitude, lng: targetStop.longitude },
    { currentSpeedMps: trip.lastSpeedMps, skipNetwork: options?.skipNetwork },
  );
  const status: BusArrivalStatus = estimate.durationSeconds <= 35 ? 'ARRIVING_NOW' : 'APPROACHING';
  return {
    ...base,
    status,
    isEligible: true,
    etaSeconds: estimate.durationSeconds,
    etaLabel: formatEtaLabel(status, estimate.durationSeconds),
    etaSource: estimate.source,
    trafficAware: estimate.trafficAware,
    distanceRemainingMeters: estimate.distanceMeters,
    nextStopName: targetStop.stopName,
    stopsAway: 1,
  };
}

/**
 * Sorts evaluated arrivals: eligible buses first sorted by shortest ETA ascending,
 * placing the first eligible bus as `isFirstArriving = true`.
 */
export function prioritizeArrivals(arrivals: EvaluatedBusArrival[]): {
  firstArriving: EvaluatedBusArrival | null;
  upcoming: EvaluatedBusArrival[];
  other: EvaluatedBusArrival[];
} {
  const eligible = arrivals
    .filter((a) => a.isEligible && a.etaSeconds !== null)
    .sort((a, b) => (a.etaSeconds ?? Infinity) - (b.etaSeconds ?? Infinity));

  const other = arrivals.filter((a) => !a.isEligible || a.etaSeconds === null);

  if (eligible.length > 0) {
    eligible[0].isFirstArriving = true;
  }

  return {
    firstArriving: eligible[0] ?? null,
    upcoming: eligible,
    other,
  };
}

/**
 * Full database-backed arrival calculation for a specific route stop.
 */
export async function getArrivalsForStop(stopId: string, userId?: string) {
  const stop = await prisma.routeStop.findUnique({
    where: { id: stopId },
    include: { route: true },
  });
  if (!stop) return null;

  // Fetch all active or paused trips on this route
  const trips = await prisma.trip.findMany({
    where: {
      routeId: stop.routeId,
      status: { in: ['ACTIVE', 'PAUSED'] },
    },
    include: {
      bus: true,
      driver: true,
      route: {
        include: {
          stops: { orderBy: { sequenceOrder: 'asc' } },
        },
      },
    },
  });

  // Also load any opposite-direction active trips passing near the same stop name
  // so UI can inform the user they are opposite-direction / excluded (never ranked)
  const oppositeTrips = await prisma.trip.findMany({
    where: {
      routeId: { not: stop.routeId },
      status: 'ACTIVE',
      route: {
        stops: {
          some: { stopName: { equals: stop.stopName, mode: 'insensitive' } },
        },
      },
    },
    include: {
      bus: true,
      driver: true,
      route: true,
    },
  });

  const missedTripIds = new Set<string>();
  if (userId) {
    const events = await prisma.boardingEvent.findMany({
      where: {
        userId,
        stopId,
        eventType: 'MISSED',
      },
      select: { tripId: true },
    });
    for (const e of events) missedTripIds.add(e.tripId);
  }

  const evaluatedRaw = await Promise.all(
    trips.map((trip) => evaluateTripForStop(trip, stop, { missedTripIds })),
  );
  const evaluated = evaluatedRaw.filter((x): x is EvaluatedBusArrival => x !== null);
  const { firstArriving, upcoming, other } = prioritizeArrivals(evaluated);

  const nowMs = Date.now();
  const excludedOppositeDirection: EvaluatedBusArrival[] = oppositeTrips.map((t) => ({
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
    targetStopId: stop.id,
    targetStopName: stop.stopName,
    status: 'WRONG_DIRECTION',
    isEligible: false,
    isFirstArriving: false,
    isSimulated: t.isSimulated,
    etaSeconds: null,
    etaLabel: 'Opposite / different route',
    etaSource: 'UNAVAILABLE',
    trafficAware: false,
    distanceRemainingMeters: null,
    currentLat: t.lastLat,
    currentLng: t.lastLng,
    speedMps: t.lastSpeedMps,
    heading: t.lastHeading,
    accuracyMeters: t.lastAccuracyMeters,
    lastLocationAt: t.lastLocationAt?.toISOString() ?? null,
    gpsAgeSeconds: t.lastLocationAt ? Math.max(0, Math.round((nowMs - t.lastLocationAt.getTime()) / 1000)) : null,
    nextStopName: null,
    stopsAway: null,
    tripStatus: t.status,
  }));

  return {
    stop: {
      id: stop.id,
      stopName: stop.stopName,
      landmark: stop.landmark,
      latitude: stop.latitude,
      longitude: stop.longitude,
      sequenceOrder: stop.sequenceOrder,
      routeId: stop.routeId,
      routeCode: stop.route.routeCode,
      routeName: stop.route.name,
      routeDirection: stop.route.direction,
      routeColor: stop.route.colorHex,
    },
    computedAt: new Date().toISOString(),
    firstArriving,
    upcoming,
    other: [...other, ...excludedOppositeDirection],
  };
}
