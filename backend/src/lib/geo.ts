export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_METERS = 6_371_000;

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function bearingDegrees(from: LatLng, to: LatLng): number {
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLng = toRad(to.lng - from.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function angleDiffDegrees(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

/**
 * Project point P onto segment AB and return clamped t in [0,1] + closest point + perpendicular distance (meters)
 */
export function projectPointOnSegment(
  p: LatLng,
  a: LatLng,
  b: LatLng,
): { t: number; closest: LatLng; distanceMeters: number } {
  const cosLat = Math.cos(toRad((a.lat + b.lat) / 2));
  const ax = 0;
  const ay = 0;
  const bx = (b.lng - a.lng) * cosLat;
  const by = b.lat - a.lat;
  const px = (p.lng - a.lng) * cosLat;
  const py = p.lat - a.lat;
  const segLenSq = bx * bx + by * by;
  let t = 0;
  if (segLenSq > 0) {
    t = Math.max(0, Math.min(1, ((px - ax) * bx + (py - ay) * by) / segLenSq));
  }
  const closest: LatLng = {
    lat: a.lat + t * (b.lat - a.lat),
    lng: a.lng + t * (b.lng - a.lng),
  };
  return { t, closest, distanceMeters: haversineMeters(p, closest) };
}

export interface StopProgressResult {
  segmentIndex: number; // index i meaning bus is between stops[i] and stops[i+1]
  tAlongSegment: number;
  distanceFromRouteMeters: number;
  nearestStopIndex: number;
  nearestStopDistanceMeters: number;
  segmentBearing: number;
  /** Highest stop index considered definitely passed based on route geometry */
  passedStopIndex: number;
  /** Exact stop index currently approaching */
  nextStopIndex: number;
  /** Cumulative distance in meters along stop segments from bus position to targetStopIndex */
  distanceToTargetAlongRoute: (targetIndex: number) => number;
}

export function computeRouteProgress(
  busPos: LatLng,
  stops: Array<{ latitude: number; longitude: number; sequenceOrder: number }>,
  previousPassedSequence = 0,
): StopProgressResult | null {
  if (stops.length < 2) return null;

  let bestSeg = 0;
  let bestT = 0;
  let bestDist = Infinity;
  let bestClosest: LatLng = { lat: stops[0].latitude, lng: stops[0].longitude };

  for (let i = 0; i < stops.length - 1; i++) {
    const a = { lat: stops[i].latitude, lng: stops[i].longitude };
    const b = { lat: stops[i + 1].latitude, lng: stops[i + 1].longitude };
    const proj = projectPointOnSegment(busPos, a, b);
    if (proj.distanceMeters < bestDist) {
      bestDist = proj.distanceMeters;
      bestSeg = i;
      bestT = proj.t;
      bestClosest = proj.closest;
    }
  }

  // Also check nearest stop directly
  let nearestStopIndex = 0;
  let nearestStopDist = Infinity;
  for (let i = 0; i < stops.length; i++) {
    const d = haversineMeters(busPos, { lat: stops[i].latitude, lng: stops[i].longitude });
    if (d < nearestStopDist) {
      nearestStopDist = d;
      nearestStopIndex = i;
    }
  }

  const segStart = { lat: stops[bestSeg].latitude, lng: stops[bestSeg].longitude };
  const segEnd = { lat: stops[bestSeg + 1].latitude, lng: stops[bestSeg + 1].longitude };
  const segBearing = bearingDegrees(segStart, segEnd);

  // Determine passed stop index:
  // A stop is passed when:
  // 1. Previous trip state already recorded it as passed (monotonic along trip), OR
  // 2. Bus is on a segment strictly after that stop AND more than 80m past it along the segment
  const segLength = haversineMeters(segStart, segEnd);
  const distPastSegStart = bestT * segLength;
  const distBeforeSegEnd = (1 - bestT) * segLength;

  let geomPassedIndex = bestSeg - 1;
  if (distPastSegStart > 80) {
    geomPassedIndex = bestSeg;
  }
  if (distBeforeSegEnd < 60 && bestSeg + 1 === stops.length - 1) {
    geomPassedIndex = bestSeg + 1;
  }

  // Map previousPassedSequence to index
  let prevIdx = -1;
  for (let i = 0; i < stops.length; i++) {
    if (stops[i].sequenceOrder <= previousPassedSequence) {
      prevIdx = i;
    }
  }
  const passedStopIndex = Math.max(geomPassedIndex, prevIdx);
  const nextStopIndex = Math.min(stops.length - 1, Math.max(0, passedStopIndex + 1));

  // Distance along route polyline segments from projected bus position to target stop
  const distanceToTargetAlongRoute = (targetIndex: number): number => {
    if (targetIndex <= passedStopIndex) return 0;
    if (targetIndex === bestSeg + 1) {
      return haversineMeters(bestClosest, segEnd) + Math.min(bestDist, 100);
    }
    if (targetIndex > bestSeg + 1) {
      let total = haversineMeters(bestClosest, segEnd);
      for (let i = bestSeg + 1; i < targetIndex; i++) {
        total += haversineMeters(
          { lat: stops[i].latitude, lng: stops[i].longitude },
          { lat: stops[i + 1].latitude, lng: stops[i + 1].longitude },
        );
      }
      return total + Math.min(bestDist, 100);
    }
    // Bus hasn't reached segment start yet (targetIndex <= bestSeg but not marked passed)
    return haversineMeters(busPos, { lat: stops[targetIndex].latitude, lng: stops[targetIndex].longitude });
  };

  return {
    segmentIndex: bestSeg,
    tAlongSegment: bestT,
    distanceFromRouteMeters: bestDist,
    nearestStopIndex,
    nearestStopDistanceMeters: nearestStopDist,
    segmentBearing: segBearing,
    passedStopIndex,
    nextStopIndex,
    distanceToTargetAlongRoute,
  };
}
