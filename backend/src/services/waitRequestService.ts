import { prisma } from '../lib/prisma.js';
import { env } from '../config/env.js';
import { AppError } from '../lib/errors.js';
import { estimateWalkingEta } from './routing/index.js';
import { getArrivalsForStop } from './etaService.js';

type WaitBroadcaster = {
  emitWaitRequestToDriver: (driverUserId: string, payload: unknown) => void;
  emitWaitRequestUpdateToStudent: (studentUserId: string, payload: unknown) => void;
  emitWaitRequestToAdmins: (payload: unknown) => void;
};

let waitBroadcaster: WaitBroadcaster | null = null;
export function registerWaitBroadcaster(fn: WaitBroadcaster) {
  waitBroadcaster = fn;
}

export interface WaitEligibilityResult {
  eligible: boolean;
  reason?: string;
  targetBus?: {
    tripId: string;
    busId: string;
    busNumber: string;
    busName: string;
    etaSeconds: number;
    etaLabel: string;
    isSimulated: boolean;
  };
  studentWalkEtaSeconds: number | null;
  studentWalkDistanceMeters: number | null;
  studentWalkSource: string | null;
  activeRequest?: unknown;
  cooldownRemainingSeconds?: number;
}

export async function checkWaitRequestEligibility(
  studentId: string,
  stopId: string,
  studentLat: number,
  studentLng: number,
  options?: { skipNetwork?: boolean },
): Promise<WaitEligibilityResult> {
  // Check for existing pending request first
  await expireStaleWaitRequests();

  const existingPending = await prisma.waitRequest.findFirst({
    where: { studentId, status: 'PENDING', expiresAt: { gt: new Date() } },
    include: {
      bus: { select: { busNumber: true, busName: true } },
      stop: { select: { stopName: true } },
    },
  });

  // Cooldown check
  const cooldownCutoff = new Date(Date.now() - env.WAIT_REQUEST_COOLDOWN_SECONDS * 1000);
  const recentRequest = await prisma.waitRequest.findFirst({
    where: { studentId, createdAt: { gt: cooldownCutoff } },
    orderBy: { createdAt: 'desc' },
  });

  const walkEstimate = await estimateWalkingEta(
    { lat: studentLat, lng: studentLng },
    await getStopCoords(stopId),
    { skipNetwork: options?.skipNetwork },
  );

  if (existingPending) {
    return {
      eligible: false,
      reason: 'You already have an active wait request pending response.',
      studentWalkEtaSeconds: walkEstimate.durationSeconds,
      studentWalkDistanceMeters: walkEstimate.distanceMeters,
      studentWalkSource: walkEstimate.source,
      activeRequest: existingPending,
    };
  }

  if (recentRequest) {
    const elapsed = (Date.now() - recentRequest.createdAt.getTime()) / 1000;
    const remaining = Math.max(1, Math.ceil(env.WAIT_REQUEST_COOLDOWN_SECONDS - elapsed));
    return {
      eligible: false,
      reason: `Please wait ${remaining}s before sending another wait request.`,
      studentWalkEtaSeconds: walkEstimate.durationSeconds,
      studentWalkDistanceMeters: walkEstimate.distanceMeters,
      studentWalkSource: walkEstimate.source,
      cooldownRemainingSeconds: remaining,
    };
  }

  const arrivals = await getArrivalsForStop(stopId);
  if (!arrivals || !arrivals.firstArriving) {
    return {
      eligible: false,
      reason: 'No active bus is currently approaching this stop.',
      studentWalkEtaSeconds: walkEstimate.durationSeconds,
      studentWalkDistanceMeters: walkEstimate.distanceMeters,
      studentWalkSource: walkEstimate.source,
    };
  }

  const first = arrivals.firstArriving;
  if (!first.isEligible || first.etaSeconds === null) {
    return {
      eligible: false,
      reason: 'First bus ETA is currently unavailable.',
      studentWalkEtaSeconds: walkEstimate.durationSeconds,
      studentWalkDistanceMeters: walkEstimate.distanceMeters,
      studentWalkSource: walkEstimate.source,
    };
  }

  // Condition 1: Student walking time <= ~2 min (configured WAIT_REQUEST_MAX_WALK_SECONDS, default 150s buffer)
  if (walkEstimate.durationSeconds > env.WAIT_REQUEST_MAX_WALK_SECONDS) {
    return {
      eligible: false,
      reason: `Walking ETA (${Math.ceil(walkEstimate.durationSeconds / 60)} min) is too far from this boarding point. "Arrive in 2 mins" unlocks when you are within ~2 minutes walk.`,
      studentWalkEtaSeconds: walkEstimate.durationSeconds,
      studentWalkDistanceMeters: walkEstimate.distanceMeters,
      studentWalkSource: walkEstimate.source,
    };
  }

  // Condition 2: Approaching bus has not passed the stop yet and is reasonably close
  const maxBusWindow = Math.max(env.WAIT_REQUEST_MAX_BUS_ETA_SECONDS, 420);
  if (first.etaSeconds > maxBusWindow) {
    return {
      eligible: false,
      reason: `The approaching bus (${first.busNumber}) is ${first.etaLabel}. "Arrive in 2 mins" opens as the bus approaches this boarding point.`,
      studentWalkEtaSeconds: walkEstimate.durationSeconds,
      studentWalkDistanceMeters: walkEstimate.distanceMeters,
      studentWalkSource: walkEstimate.source,
    };
  }

  return {
    eligible: true,
    targetBus: {
      tripId: first.tripId,
      busId: first.busId,
      busNumber: first.busNumber,
      busName: first.busName,
      etaSeconds: first.etaSeconds,
      etaLabel: first.etaLabel,
      isSimulated: first.isSimulated,
    },
    studentWalkEtaSeconds: walkEstimate.durationSeconds,
    studentWalkDistanceMeters: walkEstimate.distanceMeters,
    studentWalkSource: walkEstimate.source,
  };
}

async function getStopCoords(stopId: string) {
  const stop = await prisma.routeStop.findUnique({
    where: { id: stopId },
    select: { latitude: true, longitude: true },
  });
  if (!stop) throw new AppError(404, 'Selected bus stop not found.', 'STOP_NOT_FOUND');
  return { lat: stop.latitude, lng: stop.longitude };
}

export async function createWaitRequest(
  studentId: string,
  studentUserId: string,
  stopId: string,
  studentLat: number,
  studentLng: number,
) {
  const eligibility = await checkWaitRequestEligibility(studentId, stopId, studentLat, studentLng);
  if (!eligibility.eligible || !eligibility.targetBus) {
    throw new AppError(
      400,
      eligibility.reason || 'Wait request conditions are not currently met.',
      'WAIT_REQUEST_NOT_ELIGIBLE',
      eligibility,
    );
  }

  const trip = await prisma.trip.findUnique({
    where: { id: eligibility.targetBus.tripId },
    include: {
      driver: { include: { user: { select: { id: true } } } },
      bus: true,
      route: true,
    },
  });
  if (!trip || trip.status !== 'ACTIVE') {
    throw new AppError(409, 'Target bus is no longer on an active trip.', 'TRIP_NOT_ACTIVE');
  }

  const stop = await prisma.routeStop.findUnique({ where: { id: stopId } });
  if (!stop || stop.routeId !== trip.routeId) {
    throw new AppError(400, 'Selected stop does not belong to the approaching bus route.', 'INVALID_STOP');
  }

  const expiresAt = new Date(Date.now() + env.WAIT_REQUEST_EXPIRY_SECONDS * 1000);
  const request = await prisma.waitRequest.create({
    data: {
      studentId,
      busId: trip.busId,
      tripId: trip.id,
      stopId: stop.id,
      status: 'PENDING',
      studentWalkEtaSecs: eligibility.studentWalkEtaSeconds ?? 120,
      busEtaAtRequestSecs: eligibility.targetBus.etaSeconds,
      requestedWaitSeconds: 120,
      expiresAt,
    },
    include: {
      bus: { select: { id: true, busNumber: true, busName: true } },
      stop: { select: { id: true, stopName: true, sequenceOrder: true } },
      trip: { select: { id: true, routeId: true, isSimulated: true } },
    },
  });

  // Create notification record strictly for the assigned driver (without exposing student regNo/private details)
  await prisma.notification.create({
    data: {
      userId: trip.driver.user.id,
      type: 'WAIT_REQUEST',
      title: 'Student Arriving in 2 Minutes',
      message: `A student will arrive at ${stop.stopName} in approx. ${Math.max(1, Math.round((eligibility.studentWalkEtaSeconds ?? 120) / 60))} min.`,
      dataJson: JSON.stringify({
        waitRequestId: request.id,
        stopName: stop.stopName,
        busNumber: trip.bus.busNumber,
        walkEtaSecs: request.studentWalkEtaSecs,
        requestedWaitSeconds: 120,
      }),
    },
  });

  // Public/driver payload — intentionally omits student name/registration number for privacy
  const driverPayload = {
    id: request.id,
    tripId: request.tripId,
    busId: request.busId,
    busNumber: request.bus.busNumber,
    busName: request.bus.busName,
    stopId: request.stopId,
    stopName: request.stop.stopName,
    status: request.status,
    studentWalkEtaSecs: request.studentWalkEtaSecs,
    busEtaAtRequestSecs: request.busEtaAtRequestSecs,
    requestedWaitSeconds: request.requestedWaitSeconds,
    expiresAt: request.expiresAt.toISOString(),
    createdAt: request.createdAt.toISOString(),
  };

  // Notify ONLY the target approaching bus driver (plus admins & the requesting student)
  waitBroadcaster?.emitWaitRequestToDriver(trip.driver.user.id, driverPayload);
  waitBroadcaster?.emitWaitRequestUpdateToStudent(studentUserId, driverPayload);
  waitBroadcaster?.emitWaitRequestToAdmins(driverPayload);

  return driverPayload;
}

export async function respondToWaitRequest(
  driverId: string,
  requestId: string,
  action: 'ACCEPT' | 'DECLINE',
  note?: string,
) {
  await expireStaleWaitRequests();

  const request = await prisma.waitRequest.findUnique({
    where: { id: requestId },
    include: {
      trip: true,
      bus: true,
      stop: true,
      student: { include: { user: { select: { id: true } } } },
    },
  });

  if (!request) throw new AppError(404, 'Wait request not found.', 'NOT_FOUND');
  if (request.trip.driverId !== driverId) {
    throw new AppError(403, 'This wait request is not assigned to your active trip.', 'FORBIDDEN');
  }
  if (request.status !== 'PENDING') {
    throw new AppError(409, `This request has already been ${request.status.toLowerCase()}.`, 'ALREADY_HANDLED');
  }
  if (request.expiresAt.getTime() <= Date.now()) {
    await prisma.waitRequest.update({
      where: { id: requestId },
      data: { status: 'EXPIRED' },
    });
    throw new AppError(409, 'This wait request has expired.', 'REQUEST_EXPIRED');
  }

  const status = action === 'ACCEPT' ? 'ACCEPTED' : 'DECLINED';
  const defaultMessage =
    action === 'ACCEPT'
      ? 'Driver acknowledged your request. Please reach the stop safely.'
      : 'The driver cannot wait. Please check the next arriving bus.';

  const updated = await prisma.waitRequest.update({
    where: { id: requestId },
    data: {
      status,
      driverNote: note?.trim() || defaultMessage,
      respondedAt: new Date(),
    },
    include: {
      bus: { select: { id: true, busNumber: true, busName: true } },
      stop: { select: { id: true, stopName: true } },
    },
  });

  await prisma.notification.create({
    data: {
      userId: request.student.user.id,
      type: 'WAIT_RESPONSE',
      title: action === 'ACCEPT' ? 'Wait Request Acknowledged' : 'Driver Cannot Wait',
      message: updated.driverNote || defaultMessage,
      dataJson: JSON.stringify({
        waitRequestId: updated.id,
        status: updated.status,
        busNumber: updated.bus.busNumber,
        stopName: updated.stop.stopName,
      }),
    },
  });

  const payload = {
    id: updated.id,
    tripId: updated.tripId,
    busId: updated.busId,
    busNumber: updated.bus.busNumber,
    busName: updated.bus.busName,
    stopId: updated.stopId,
    stopName: updated.stop.stopName,
    status: updated.status,
    studentWalkEtaSecs: updated.studentWalkEtaSecs,
    busEtaAtRequestSecs: updated.busEtaAtRequestSecs,
    requestedWaitSeconds: updated.requestedWaitSeconds,
    driverNote: updated.driverNote,
    respondedAt: updated.respondedAt?.toISOString() ?? null,
    expiresAt: updated.expiresAt.toISOString(),
    createdAt: updated.createdAt.toISOString(),
  };

  waitBroadcaster?.emitWaitRequestUpdateToStudent(request.student.user.id, payload);
  waitBroadcaster?.emitWaitRequestToAdmins(payload);

  return payload;
}

export async function expireStaleWaitRequests(): Promise<number> {
  const stale = await prisma.waitRequest.findMany({
    where: {
      status: 'PENDING',
      expiresAt: { lte: new Date() },
    },
    include: {
      student: { select: { userId: true } },
      bus: { select: { busNumber: true, busName: true } },
      stop: { select: { stopName: true } },
    },
  });

  if (stale.length === 0) return 0;

  await prisma.waitRequest.updateMany({
    where: { id: { in: stale.map((s) => s.id) } },
    data: { status: 'EXPIRED', driverNote: 'Request expired after 60 seconds with no response.' },
  });

  for (const s of stale) {
    const payload = {
      id: s.id,
      tripId: s.tripId,
      busId: s.busId,
      busNumber: s.bus.busNumber,
      busName: s.bus.busName,
      stopId: s.stopId,
      stopName: s.stop.stopName,
      status: 'EXPIRED',
      studentWalkEtaSecs: s.studentWalkEtaSecs,
      busEtaAtRequestSecs: s.busEtaAtRequestSecs,
      requestedWaitSeconds: s.requestedWaitSeconds,
      driverNote: 'Request expired after 60 seconds with no response.',
      expiresAt: s.expiresAt.toISOString(),
      createdAt: s.createdAt.toISOString(),
    };
    waitBroadcaster?.emitWaitRequestUpdateToStudent(s.student.userId, payload);
    waitBroadcaster?.emitWaitRequestToAdmins(payload);
  }

  return stale.length;
}
