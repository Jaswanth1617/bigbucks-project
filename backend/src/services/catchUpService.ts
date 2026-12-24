import { prisma } from '../lib/prisma.js';
import { computeRouteProgress, haversineMeters, type LatLng } from '../lib/geo.js';
import {
  estimateDrivingEta,
  estimateWalkingEta,
  getWalkingNavigationRoute,
  type RouteEtaSource,
} from './routing/index.js';

export type CatchStatus = 'CAN_CATCH' | 'TIGHT_CATCH' | 'TOO_LATE' | 'PASSED';

export interface CatchUpStopEvaluation {
  id: string;
  stopName: string;
  landmark: string | null;
  sequenceOrder: number;
  latitude: number;
  longitude: number;
  busEtaSeconds: number;
  studentEtaSeconds: number;
  studentDistanceMeters: number;
  /** Positive means student arrives BEFORE bus (spare time) */
  marginSeconds: number;
  catchStatus: CatchStatus;
  canRequestArriveIn2Min: boolean;
}

export interface PureStopCandidate {
  id: string;
  stopName: string;
  landmark: string | null;
  sequenceOrder: number;
  latitude: number;
  longitude: number;
}

/**
 * Pure catch-up stop selector so we can unit-test exact scenarios
 * (e.g. Kargil Nagar -> Vellanchetty missed -> Thiruvottiyur Market Bus 5m vs Student 10m -> next catchable stop).
 */
export function selectBestCatchUpStop(
  candidates: Array<{
    stop: PureStopCandidate;
    busEtaSeconds: number;
    studentEtaSeconds: number;
    studentDistanceMeters: number;
  }>,
  maxArriveIn2MinSecs = 150,
): {
  recommended: CatchUpStopEvaluation | null;
  evaluated: CatchUpStopEvaluation[];
} {
  const evaluated: CatchUpStopEvaluation[] = candidates.map((c) => {
    const marginSeconds = c.busEtaSeconds - c.studentEtaSeconds;
    let catchStatus: CatchStatus = 'TOO_LATE';
    if (marginSeconds >= 30) {
      catchStatus = 'CAN_CATCH';
    } else if (marginSeconds >= -90) {
      catchStatus = 'TIGHT_CATCH';
    }
    return {
      ...c.stop,
      busEtaSeconds: Math.round(c.busEtaSeconds),
      studentEtaSeconds: Math.round(c.studentEtaSeconds),
      studentDistanceMeters: Math.round(c.studentDistanceMeters),
      marginSeconds: Math.round(marginSeconds),
      catchStatus,
      canRequestArriveIn2Min: c.studentEtaSeconds <= maxArriveIn2MinSecs && c.busEtaSeconds >= 0,
    };
  });

  // Always pick the shortest possible arrival stop to catch the bus:
  // 1. Prefer CAN_CATCH sorted by lowest busEtaSeconds (catch soonest!), tie-break by shortest studentEtaSeconds & distance.
  // 2. Otherwise TIGHT_CATCH sorted by lowest busEtaSeconds, tie-break by shortest studentEtaSeconds.
  // 3. Otherwise closest stop by studentEtaSeconds.
  const byFastestCatch = (a: CatchUpStopEvaluation, b: CatchUpStopEvaluation) =>
    a.busEtaSeconds - b.busEtaSeconds ||
    a.studentEtaSeconds - b.studentEtaSeconds ||
    a.studentDistanceMeters - b.studentDistanceMeters;

  const canCatch = evaluated.filter((e) => e.catchStatus === 'CAN_CATCH').sort(byFastestCatch);
  const tightCatch = evaluated.filter((e) => e.catchStatus === 'TIGHT_CATCH').sort(byFastestCatch);
  const fallbackByClosest = [...evaluated].sort(
    (a, b) => a.studentEtaSeconds - b.studentEtaSeconds || a.studentDistanceMeters - b.studentDistanceMeters,
  );

  const recommended = canCatch[0] ?? tightCatch[0] ?? fallbackByClosest[0] ?? null;

  return { recommended, evaluated };
}

export async function computeCatchUpPlan(params: {
  stopId: string;
  studentLat: number;
  studentLng: number;
  tripId?: string;
  userId?: string;
}) {
  const selectedStop = await prisma.routeStop.findUnique({
    where: { id: params.stopId },
    include: {
      route: {
        include: { stops: { orderBy: { sequenceOrder: 'asc' } } },
      },
    },
  });
  if (!selectedStop) return null;

  const studentPos: LatLng = { lat: params.studentLat, lng: params.studentLng };
  const routeStops = selectedStop.route.stops;

  // Locate target trip (explicitly specified, or active trip on this route)
  let trip = params.tripId
    ? await prisma.trip.findUnique({
        where: { id: params.tripId },
        include: {
          bus: true,
          driver: { select: { driverName: true } },
          route: { include: { stops: { orderBy: { sequenceOrder: 'asc' } } } },
        },
      })
    : null;

  if (!trip) {
    const activeTrips = await prisma.trip.findMany({
      where: { routeId: selectedStop.routeId, status: 'ACTIVE' },
      include: {
        bus: true,
        driver: { select: { driverName: true } },
        route: { include: { stops: { orderBy: { sequenceOrder: 'asc' } } } },
      },
    });
    // Prefer an approaching trip, or the most recently passed trip if user missed it
    trip =
      activeTrips.find((t) => t.passedStopSequence < selectedStop.sequenceOrder) ??
      activeTrips[0] ??
      null;
  }

  // If no active bus is running on this route, still navigate student to their selected stop cleanly
  if (!trip || trip.status !== 'ACTIVE' || trip.lastLat === null || trip.lastLng === null) {
    const nav = await getWalkingNavigationRoute(studentPos, {
      lat: selectedStop.latitude,
      lng: selectedStop.longitude,
    });
    return {
      bus: null,
      notification: {
        type: 'NO_ACTIVE_BUS' as const,
        title: `Route to ${selectedStop.stopName}`,
        message: 'No live bus is active on this route right now. Showing walking directions to your selected boarding point.',
      },
      selectedStop: {
        id: selectedStop.id,
        stopName: selectedStop.stopName,
        sequenceOrder: selectedStop.sequenceOrder,
        latitude: selectedStop.latitude,
        longitude: selectedStop.longitude,
      },
      recommendedStop: {
        id: selectedStop.id,
        stopName: selectedStop.stopName,
        landmark: selectedStop.landmark,
        sequenceOrder: selectedStop.sequenceOrder,
        latitude: selectedStop.latitude,
        longitude: selectedStop.longitude,
        busEtaSeconds: 0,
        studentEtaSeconds: nav.durationSeconds,
        studentDistanceMeters: nav.distanceMeters,
        marginSeconds: 0,
        catchStatus: 'TOO_LATE' as CatchStatus,
        canRequestArriveIn2Min: false,
      },
      navigationPolyline: nav.polyline,
      navigationSource: nav.source as RouteEtaSource,
      upcomingStops: [] as CatchUpStopEvaluation[],
    };
  }

  const stops = trip.route.stops;
  const busPos: LatLng = { lat: trip.lastLat, lng: trip.lastLng };
  const progress = computeRouteProgress(busPos, stops, trip.passedStopSequence);
  const currentPassedSeq =
    progress && progress.passedStopIndex >= 0 && stops[progress.passedStopIndex]
      ? Math.max(trip.passedStopSequence, stops[progress.passedStopIndex].sequenceOrder)
      : trip.passedStopSequence;

  // Check if user manually marked this trip missed at the selected stop
  let manuallyMissed = false;
  if (params.userId) {
    const evt = await prisma.boardingEvent.findFirst({
      where: {
        userId: params.userId,
        tripId: trip.id,
        stopId: selectedStop.id,
        eventType: 'MISSED',
      },
    });
    manuallyMissed = Boolean(evt);
  }

  const hasPassedSelectedStop = manuallyMissed || currentPassedSeq >= selectedStop.sequenceOrder;

  // Candidate stops: if bus passed selected stop, examine ALL stops strictly AFTER it;
  // otherwise examine selected stop and onward so student sees both current & fallback options.
  const upcomingCandidates = stops.filter((s) =>
    hasPassedSelectedStop
      ? s.sequenceOrder > Math.max(selectedStop.sequenceOrder, currentPassedSeq)
      : s.sequenceOrder >= selectedStop.sequenceOrder && s.sequenceOrder > currentPassedSeq,
  );

  // If no stops remain ahead (bus reached final campus stop)
  if (upcomingCandidates.length === 0) {
    const nav = await getWalkingNavigationRoute(studentPos, {
      lat: selectedStop.latitude,
      lng: selectedStop.longitude,
    });
    return {
      bus: {
        tripId: trip.id,
        busId: trip.busId,
        busNumber: trip.bus.busNumber,
        busName: trip.bus.busName,
        isSimulated: trip.isSimulated,
        hasPassedSelectedStop: true,
        passedStopName: selectedStop.stopName,
        nextStopName: null,
        nextStopEtaSeconds: null,
      },
      notification: {
        type: 'MISSED_BUS' as const,
        title: `Bus ${trip.bus.busNumber} has passed your final boarding stop`,
        message: `${trip.bus.busNumber} already passed ${selectedStop.stopName} and is reaching St. Joseph's College of Engineering. Please wait for the next bus.`,
      },
      selectedStop: {
        id: selectedStop.id,
        stopName: selectedStop.stopName,
        sequenceOrder: selectedStop.sequenceOrder,
        latitude: selectedStop.latitude,
        longitude: selectedStop.longitude,
      },
      recommendedStop: null,
      navigationPolyline: nav.polyline,
      navigationSource: nav.source as RouteEtaSource,
      upcomingStops: [] as CatchUpStopEvaluation[],
    };
  }

  // Evaluate bus ETA and student walking ETA for every upcoming stop efficiently
  // Use road-based estimate for the first stop and blend remaining segment distances
  const speedMps =
    typeof trip.lastSpeedMps === 'number' && trip.lastSpeedMps > 2.5
      ? Math.min(14, Math.max(4.5, trip.lastSpeedMps * 0.6 + 8.33 * 0.4))
      : 8.33; // ~30 km/h urban bus

  const firstCandidate = upcomingCandidates[0];
  const firstBusRouteDist = progress
    ? progress.distanceToTargetAlongRoute(stops.findIndex((s) => s.id === firstCandidate.id))
    : haversineMeters(busPos, { lat: firstCandidate.latitude, lng: firstCandidate.longitude });

  const firstBusEstimate = await estimateDrivingEta(
    busPos,
    { lat: firstCandidate.latitude, lng: firstCandidate.longitude },
    { currentSpeedMps: trip.lastSpeedMps, routeDistanceMeters: firstBusRouteDist },
  );

  // Build cumulative bus ETA across all remaining stops (adds realistic ~25s dwell per stop)
  const candidatesWithEtas: Array<{
    stop: PureStopCandidate;
    busEtaSeconds: number;
    studentEtaSeconds: number;
    studentDistanceMeters: number;
  }> = [];

  let cumulativeBusSecs = firstBusEstimate.durationSeconds;
  for (let i = 0; i < upcomingCandidates.length; i++) {
    const s = upcomingCandidates[i];
    if (i > 0) {
      const prev = upcomingCandidates[i - 1];
      const legMeters = haversineMeters(
        { lat: prev.latitude, lng: prev.longitude },
        { lat: s.latitude, lng: s.longitude },
      ) * 1.25;
      cumulativeBusSecs += Math.round(legMeters / speedMps) + 25;
    }

    // Use live walking ETA API for the first 3 candidates (to stay snappy), road-factor walk estimate beyond
    const walkEst = await estimateWalkingEta(
      studentPos,
      { lat: s.latitude, lng: s.longitude },
      { skipNetwork: i >= 3 },
    );

    candidatesWithEtas.push({
      stop: {
        id: s.id,
        stopName: s.stopName,
        landmark: s.landmark,
        sequenceOrder: s.sequenceOrder,
        latitude: s.latitude,
        longitude: s.longitude,
      },
      busEtaSeconds: cumulativeBusSecs,
      studentEtaSeconds: walkEst.durationSeconds,
      studentDistanceMeters: walkEst.distanceMeters,
    });
  }

  const { recommended, evaluated } = selectBestCatchUpStop(candidatesWithEtas);
  const targetStop = recommended ?? evaluated[0];
  const nextStopEval = evaluated[0];

  // Fetch exact walking navigation polyline ONLY for Student -> Recommended Boarding Point
  const nav = await getWalkingNavigationRoute(studentPos, {
    lat: targetStop.latitude,
    lng: targetStop.longitude,
  });

  const fmtMin = (secs: number) => (secs <= 35 ? 'arriving now' : `${Math.max(1, Math.round(secs / 60))} min`);

  const notification = hasPassedSelectedStop
    ? {
        type: 'MISSED_BUS' as const,
        title: `Bus ${trip.bus.busNumber} passed ${selectedStop.stopName}`,
        message:
          recommended && recommended.id !== nextStopEval.id
            ? `Next stop ${nextStopEval.stopName} arrives in ${fmtMin(nextStopEval.busEtaSeconds)} (your walk: ${fmtMin(nextStopEval.studentEtaSeconds)}). Best stop to catch: ${recommended.stopName} (bus in ${fmtMin(recommended.busEtaSeconds)}, your walk ${fmtMin(recommended.studentEtaSeconds)}).`
            : `Next stop: ${nextStopEval.stopName} — bus arriving in ${fmtMin(nextStopEval.busEtaSeconds)}. Your walk time: ${fmtMin(nextStopEval.studentEtaSeconds)}.`,
      }
    : {
        type: 'APPROACHING' as const,
        title: `Navigate to ${targetStop.stopName}`,
        message: `Bus ${trip.bus.busNumber} arrives in ${fmtMin(targetStop.busEtaSeconds)}. Your walk: ${fmtMin(targetStop.studentEtaSeconds)}.`,
      };

  return {
    bus: {
      tripId: trip.id,
      busId: trip.busId,
      busNumber: trip.bus.busNumber,
      busName: trip.bus.busName,
      isSimulated: trip.isSimulated,
      hasPassedSelectedStop,
      passedStopName: selectedStop.stopName,
      nextStopName: nextStopEval.stopName,
      nextStopEtaSeconds: nextStopEval.busEtaSeconds,
    },
    notification,
    selectedStop: {
      id: selectedStop.id,
      stopName: selectedStop.stopName,
      sequenceOrder: selectedStop.sequenceOrder,
      latitude: selectedStop.latitude,
      longitude: selectedStop.longitude,
    },
    recommendedStop: {
      ...targetStop,
      studentEtaSeconds: nav.durationSeconds,
      studentDistanceMeters: nav.distanceMeters,
      marginSeconds: targetStop.busEtaSeconds - nav.durationSeconds,
      canRequestArriveIn2Min: nav.durationSeconds <= 150 && targetStop.busEtaSeconds >= 0,
    },
    navigationPolyline: nav.polyline,
    navigationSource: nav.source as RouteEtaSource,
    upcomingStops: evaluated,
  };
}
