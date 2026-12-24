import { prisma } from '../lib/prisma.js';
import { env } from '../config/env.js';
import { bearingDegrees, haversineMeters, type LatLng } from '../lib/geo.js';
import { AppError } from '../lib/errors.js';
import { recordGpsUpdate, startDriverTrip } from './tripService.js';
import { ensureAllRoutePolylines, ensureRoutePolyline } from './routing/index.js';

interface ActiveSimulation {
  tripId: string;
  busId: string;
  waypoints: LatLng[];
  segIndex: number;
  t: number;
  speedMps: number;
  loop: boolean;
  startSeg: number;
  timer: NodeJS.Timeout;
}

const activeSims = new Map<string, ActiveSimulation>();

export function isSimulationRunning(tripId: string): boolean {
  return activeSims.has(tripId);
}

export function stopSimulation(tripId: string): boolean {
  const sim = activeSims.get(tripId);
  if (!sim) return false;
  clearInterval(sim.timer);
  activeSims.delete(tripId);
  return true;
}

export async function startSimulationForTrip(
  tripId: string,
  options?: { speedKmh?: number; startProgressFraction?: number; loop?: boolean },
) {
  if (!env.ALLOW_SIMULATION_MODE) {
    throw new AppError(403, 'Development GPS simulation mode is disabled.', 'SIMULATION_DISABLED');
  }

  stopSimulation(tripId);

  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    include: { route: { include: { stops: { orderBy: { sequenceOrder: 'asc' } } } } },
  });
  if (!trip) throw new AppError(404, 'Trip not found.', 'NOT_FOUND');
  if (trip.status !== 'ACTIVE') {
    throw new AppError(400, 'Start the trip before activating GPS simulation.', 'TRIP_NOT_ACTIVE');
  }

  // Always snap simulated bus path to real road geometry when available
  const poly = await ensureRoutePolyline(trip.route);
  const waypoints: LatLng[] = poly.map(([lat, lng]) => ({ lat, lng }));
  if (waypoints.length < 2) {
    throw new AppError(400, 'Route needs at least 2 stops to simulate movement.', 'INSUFFICIENT_STOPS');
  }

  const speedMps = Math.max(4, Math.min(25, ((options?.speedKmh ?? 36) * 1000) / 3600));
  const frac = Math.max(0, Math.min(0.95, options?.startProgressFraction ?? 0));
  const totalSegs = waypoints.length - 1;
  const exactPos = frac * totalSegs;
  const startSeg = Math.min(totalSegs - 1, Math.floor(exactPos));
  const startT = Math.max(0, Math.min(0.98, exactPos - startSeg));

  await prisma.trip.update({
    where: { id: trip.id },
    data: { isSimulated: true },
  });

  const simState: ActiveSimulation = {
    tripId: trip.id,
    busId: trip.busId,
    waypoints,
    segIndex: startSeg,
    t: startT,
    speedMps,
    loop: Boolean(options?.loop),
    startSeg,
    timer: setInterval(() => {
      void tickSimulation(simState);
    }, 3000),
  };

  activeSims.set(trip.id, simState);
  // Immediately emit first simulated position
  await tickSimulation(simState);
  return { tripId: trip.id, simulated: true, speedKmh: Math.round(speedMps * 3.6) };
}

async function tickSimulation(sim: ActiveSimulation) {
  const stillTrip = await prisma.trip.findUnique({
    where: { id: sim.tripId },
    select: { status: true },
  });
  if (!stillTrip || stillTrip.status !== 'ACTIVE') {
    stopSimulation(sim.tripId);
    return;
  }

  let a = sim.waypoints[sim.segIndex];
  let b = sim.waypoints[sim.segIndex + 1];
  if (!a || !b) {
    stopSimulation(sim.tripId);
    return;
  }

  const stepMeters = sim.speedMps * 3; // 3s tick
  let remaining = stepMeters;

  while (remaining > 0 && sim.segIndex < sim.waypoints.length - 1) {
    a = sim.waypoints[sim.segIndex];
    b = sim.waypoints[sim.segIndex + 1];
    const len = Math.max(1, haversineMeters(a, b));
    const distLeft = (1 - sim.t) * len;
    if (remaining < distLeft) {
      sim.t += remaining / len;
      remaining = 0;
    } else {
      remaining -= distLeft;
      sim.segIndex += 1;
      sim.t = 0;
    }
  }

  if (sim.segIndex >= sim.waypoints.length - 1) {
    if (sim.loop) {
      // Reset back to start of route and clear passed stops so demo stays live
      sim.segIndex = 0;
      sim.t = 0;
      await prisma.trip.update({
        where: { id: sim.tripId },
        data: { passedStopSequence: 0, currentStopSequence: 1 },
      });
    } else {
      const end = sim.waypoints[sim.waypoints.length - 1];
      try {
        await recordGpsUpdate({
          tripId: sim.tripId,
          busId: sim.busId,
          lat: end.lat,
          lng: end.lng,
          speedMps: 0,
          heading: bearingDegrees(sim.waypoints[sim.waypoints.length - 2], end),
          accuracyMeters: 12,
          source: 'SIMULATED',
        });
      } finally {
        stopSimulation(sim.tripId);
      }
      return;
    }
  }

  a = sim.waypoints[sim.segIndex];
  b = sim.waypoints[sim.segIndex + 1];
  const lat = a.lat + sim.t * (b.lat - a.lat);
  const lng = a.lng + sim.t * (b.lng - a.lng);
  const heading = bearingDegrees(a, b);

  try {
    await recordGpsUpdate({
      tripId: sim.tripId,
      busId: sim.busId,
      lat,
      lng,
      speedMps: sim.speedMps,
      heading,
      accuracyMeters: 10,
      source: 'SIMULATED',
    });
  } catch (err) {
    console.warn('Simulation tick skipped:', err instanceof Error ? err.message : err);
    stopSimulation(sim.tripId);
  }
}

/**
 * Starts clearly labelled SIMULATED trips for demo preview in temporary no-DB mode
 * so users immediately see live moving buses, ETA prioritization, and opposite-direction exclusion.
 * Never confuses simulated data with real GPS (every trip has isSimulated = true, source = 'SIMULATED').
 */
export async function startDemoSimulatedFleet() {
  if (!env.ALLOW_SIMULATION_MODE) return;

  // Fetch real road-snapped polylines BEFORE spawning demo buses so they drive strictly on roads
  await ensureAllRoutePolylines().catch((err) =>
    console.warn('Could not precompute road polylines:', err instanceof Error ? err.message : err),
  );

  const demoConfigs: Array<{ busNumber: string; startProgressFraction: number; speedKmh: number }> = [
    // TN01 approaching Sholinganallur along Rajiv Gandhi Salai (RT-OMR-TO)
    { busNumber: 'TN01', startProgressFraction: 0.62, speedKmh: 36 },
    // TN02 further back near Thoraipakkam on same route (RT-OMR-TO)
    { busNumber: 'TN02', startProgressFraction: 0.30, speedKmh: 34 },
    // TN03 travelling opposite direction (RT-OMR-FROM)
    { busNumber: 'TN03', startProgressFraction: 0.28, speedKmh: 38 },
    // TN04 travelling on GST corridor toward St. Joseph's College (RT-GST-TO)
    { busNumber: 'TN04', startProgressFraction: 0.35, speedKmh: 40 },
  ];

  for (const cfg of demoConfigs) {
    try {
      const bus = await prisma.bus.findUnique({
        where: { busNumber: cfg.busNumber },
        include: {
          assignments: { where: { isActive: true }, take: 1 },
        },
      });
      const driverId = bus?.assignments?.[0]?.driverId;
      if (!bus || !driverId) continue;

      const trip = await startDriverTrip(driverId, true);
      await startSimulationForTrip(trip.id, {
        speedKmh: cfg.speedKmh,
        startProgressFraction: cfg.startProgressFraction,
        loop: true,
      });
    } catch (err) {
      console.warn(`Could not start demo simulation for ${cfg.busNumber}:`, err instanceof Error ? err.message : err);
    }
  }
  console.log('*** Started 4 clearly labelled SIMULATED demo buses (TN01–TN04) for live map preview. ***');
}

export function stopAllSimulations() {
  for (const id of activeSims.keys()) {
    stopSimulation(id);
  }
}
