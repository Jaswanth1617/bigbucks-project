import { describe, it, expect } from 'vitest';
import {
  evaluateTripForStop,
  prioritizeArrivals,
  type TripEvalInput,
} from '../services/etaService.js';
import { authorizeRoles, type AuthenticatedRequest } from '../middleware/auth.js';
import { hashPassword, verifyPassword, signToken, verifyToken } from '../lib/auth.js';
import { bearingDegrees } from '../lib/geo.js';

const OMR_STOPS = [
  { id: 's1', stopName: 'OMR Bus Stand', latitude: 12.9788, longitude: 80.2496, sequenceOrder: 1 },
  { id: 's2', stopName: 'Sholinganallur', latitude: 12.9009, longitude: 80.2279, sequenceOrder: 2 },
  { id: 's3', stopName: 'Navalur', latitude: 12.8456, longitude: 80.2265, sequenceOrder: 3 },
  { id: 's4', stopName: 'Kelambakkam', latitude: 12.7897, longitude: 80.2194, sequenceOrder: 4 },
  { id: 's5', stopName: 'College Campus', latitude: 12.7518, longitude: 80.1973, sequenceOrder: 5 },
];

const targetStop = { ...OMR_STOPS[1], routeId: 'route-omr-to' }; // Sholinganallur

function makeTrip(overrides: Partial<TripEvalInput> & { id: string; busNumber: string; busName: string }): TripEvalInput {
  return {
    id: overrides.id,
    busId: `bus-${overrides.busNumber}`,
    routeId: overrides.routeId ?? 'route-omr-to',
    status: overrides.status ?? 'ACTIVE',
    isSimulated: false,
    lastLat: overrides.lastLat !== undefined ? overrides.lastLat : 12.905,
    lastLng: overrides.lastLng !== undefined ? overrides.lastLng : 80.229,
    lastSpeedMps: overrides.lastSpeedMps !== undefined ? overrides.lastSpeedMps : 8.3,
    lastHeading: overrides.lastHeading !== undefined ? overrides.lastHeading : bearingDegrees({ lat: 12.9788, lng: 80.2496 }, { lat: 12.9009, lng: 80.2279 }),
    lastAccuracyMeters: 10,
    lastLocationAt: overrides.lastLocationAt !== undefined ? overrides.lastLocationAt : new Date(),
    passedStopSequence: overrides.passedStopSequence ?? 1,
    bus: { busNumber: overrides.busNumber, busName: overrides.busName, isActive: true },
    driver: { driverName: 'Test Driver' },
    route: {
      id: overrides.routeId ?? 'route-omr-to',
      routeCode: 'RT-OMR-TO',
      name: 'OMR Express (To College)',
      direction: 'TO_COLLEGE',
      colorHex: '#155EEF',
      stops: OMR_STOPS,
    },
  };
}

describe('Smart Nearest Arriving Bus Algorithm', () => {
  it('Test 1: prioritizes the bus with the shortest ETA on the same route', async () => {
    const now = Date.now();
    // TN01 is ~500m before Sholinganallur (~1 min away)
    const bus1 = makeTrip({
      id: 't1',
      busNumber: 'TN01',
      busName: 'OMR Express A',
      lastLat: 12.9052,
      lastLng: 80.2291,
      lastLocationAt: new Date(now),
    });
    // TN02 is ~5.5km before Sholinganallur (~10-12 mins away)
    const bus2 = makeTrip({
      id: 't2',
      busNumber: 'TN02',
      busName: 'OMR Express B',
      lastLat: 12.948,
      lastLng: 80.241,
      lastLocationAt: new Date(now),
    });

    const eval1 = await evaluateTripForStop(bus1, targetStop, { nowMs: now, skipNetwork: true });
    const eval2 = await evaluateTripForStop(bus2, targetStop, { nowMs: now, skipNetwork: true });

    expect(eval1).not.toBeNull();
    expect(eval2).not.toBeNull();

    const ranked = prioritizeArrivals([eval2!, eval1!]);
    expect(ranked.firstArriving?.busNumber).toBe('TN01');
    expect(ranked.firstArriving?.isFirstArriving).toBe(true);
    expect(ranked.upcoming.map((b) => b.busNumber)).toEqual(['TN01', 'TN02']);
    expect((eval1!.etaSeconds ?? 0) < (eval2!.etaSeconds ?? 0)).toBe(true);
  });

  it('Test 2: marks first bus PASSED and automatically promotes the second bus', async () => {
    const now = Date.now();
    // TN01 has already passed Sholinganallur (past stop sequence 2)
    const bus1Passed = makeTrip({
      id: 't1',
      busNumber: 'TN01',
      busName: 'OMR Express A',
      lastLat: 12.885,
      lastLng: 80.227,
      passedStopSequence: 2,
      lastLocationAt: new Date(now),
    });
    // TN02 is approaching Sholinganallur
    const bus2Approaching = makeTrip({
      id: 't2',
      busNumber: 'TN02',
      busName: 'OMR Express B',
      lastLat: 12.935,
      lastLng: 80.237,
      passedStopSequence: 1,
      lastLocationAt: new Date(now),
    });

    const e1 = await evaluateTripForStop(bus1Passed, targetStop, { nowMs: now, skipNetwork: true });
    const e2 = await evaluateTripForStop(bus2Approaching, targetStop, { nowMs: now, skipNetwork: true });

    expect(e1?.status).toBe('PASSED');
    expect(e1?.isEligible).toBe(false);

    const ranked = prioritizeArrivals([e1!, e2!]);
    expect(ranked.firstArriving?.busNumber).toBe('TN02');
    expect(ranked.upcoming.map((b) => b.busNumber)).toEqual(['TN02']);
    expect(ranked.other.some((b) => b.busNumber === 'TN01' && b.status === 'PASSED')).toBe(true);
  });

  it('Test 3: manual "I missed this bus" removes first bus and promotes next bus', async () => {
    const now = Date.now();
    const bus1 = makeTrip({ id: 't1', busNumber: 'TN01', busName: 'OMR Express A', lastLat: 12.9052, lastLng: 80.2291, lastLocationAt: new Date(now) });
    const bus2 = makeTrip({ id: 't2', busNumber: 'TN02', busName: 'OMR Express B', lastLat: 12.948, lastLng: 80.241, lastLocationAt: new Date(now) });

    const missed = new Set(['t1']);
    const e1 = await evaluateTripForStop(bus1, targetStop, { nowMs: now, missedTripIds: missed, skipNetwork: true });
    const e2 = await evaluateTripForStop(bus2, targetStop, { nowMs: now, missedTripIds: missed, skipNetwork: true });

    expect(e1?.status).toBe('MISSED');
    const ranked = prioritizeArrivals([e1!, e2!]);
    expect(ranked.firstArriving?.busNumber).toBe('TN02');
  });

  it('Test 4: excludes opposite-route and wrong-heading buses even if physically close', async () => {
    const now = Date.now();
    // Different route (reverse direction)
    const oppositeRouteBus = makeTrip({
      id: 't3',
      busNumber: 'TN03',
      busName: 'OMR Return',
      routeId: 'route-omr-from',
      lastLat: 12.901,
      lastLng: 80.228,
      lastLocationAt: new Date(now),
    });
    const evalOppRoute = await evaluateTripForStop(oppositeRouteBus, targetStop, { nowMs: now, skipNetwork: true });
    expect(evalOppRoute).toBeNull();

    // Same route, but travelling strictly in opposite heading (~180 deg reversed)
    const correctBearing = bearingDegrees({ lat: 12.9788, lng: 80.2496 }, { lat: 12.9009, lng: 80.2279 });
    const reversedHeading = (correctBearing + 180) % 360;
    const wrongHeadingBus = makeTrip({
      id: 't4',
      busNumber: 'TN04',
      busName: 'Wrong Heading Bus',
      lastLat: 12.905,
      lastLng: 80.229,
      lastSpeedMps: 8,
      lastHeading: reversedHeading,
      lastLocationAt: new Date(now),
    });
    const evalWrongHeading = await evaluateTripForStop(wrongHeadingBus, targetStop, { nowMs: now, skipNetwork: true });
    expect(evalWrongHeading?.status).toBe('WRONG_DIRECTION');
    expect(evalWrongHeading?.isEligible).toBe(false);
  });

  it('Test 5: reports GPS_UNAVAILABLE or GPS_STALE without fabricating ETAs', async () => {
    const now = Date.now();
    const noGps = makeTrip({
      id: 't5',
      busNumber: 'TN05',
      busName: 'No GPS Bus',
      lastLat: null,
      lastLng: null,
      lastLocationAt: null,
    });
    const staleGps = makeTrip({
      id: 't6',
      busNumber: 'TN06',
      busName: 'Stale GPS Bus',
      lastLat: 12.905,
      lastLng: 80.229,
      lastLocationAt: new Date(now - 90_000),
    });

    const eNoGps = await evaluateTripForStop(noGps, targetStop, { nowMs: now, staleSeconds: 25, skipNetwork: true });
    const eStale = await evaluateTripForStop(staleGps, targetStop, { nowMs: now, staleSeconds: 25, skipNetwork: true });

    expect(eNoGps?.status).toBe('GPS_UNAVAILABLE');
    expect(eNoGps?.etaSeconds).toBeNull();
    expect(eNoGps?.etaSource).toBe('UNAVAILABLE');

    expect(eStale?.status).toBe('GPS_STALE');
    expect(eStale?.etaSeconds).toBeNull();
    expect(eStale?.isEligible).toBe(false);
  });

  it('Test 6: excludes paused trips from active approaching ranking', async () => {
    const now = Date.now();
    const paused = makeTrip({ id: 't7', busNumber: 'TN07', busName: 'Paused Bus', status: 'PAUSED', lastLocationAt: new Date(now) });
    const e = await evaluateTripForStop(paused, targetStop, { nowMs: now, skipNetwork: true });
    expect(e?.status).toBe('PAUSED');
    expect(e?.isEligible).toBe(false);
  });
});

describe('Security, Password Hashing & RBAC', () => {
  it('Test 7: blocks student role from accessing admin-only endpoints', () => {
    const mw = authorizeRoles('ADMIN');
    const req = { user: { userId: 'u1', role: 'STUDENT', displayName: 'Ananya' } } as AuthenticatedRequest;
    let passedErr: unknown = null;
    mw(req, {} as any, (err?: unknown) => {
      passedErr = err;
    });
    expect(passedErr).toBeTruthy();
    expect((passedErr as { statusCode?: number }).statusCode).toBe(403);
  });

  it('hashes passwords securely and verifies JWT payloads', async () => {
    const hash = await hashPassword('Student@1234');
    expect(hash).not.toBe('Student@1234');
    expect(await verifyPassword('Student@1234', hash)).toBe(true);
    expect(await verifyPassword('WrongPass', hash)).toBe(false);

    const token = signToken({ userId: 'u-1', role: 'ADMIN', displayName: 'Admin' });
    const decoded = verifyToken(token);
    expect(decoded.role).toBe('ADMIN');
    expect(decoded.userId).toBe('u-1');
  });
});
