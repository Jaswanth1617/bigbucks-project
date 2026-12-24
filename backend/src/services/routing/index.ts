import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { haversineMeters, type LatLng } from '../../lib/geo.js';
import { GoogleRoutesProvider } from './googleRoutes.js';
import { OsrmRoutesProvider } from './osrmRoutes.js';
import type { RouteEstimate, RoutingProvider } from './types.js';

export type { RouteEstimate, RouteEtaSource, RoutingProvider } from './types.js';

const ROAD_DETOUR_FACTOR = 1.28;
const AVERAGE_CITY_BUS_MPS = 8.33; // ~30 km/h typical urban college bus speed
const AVERAGE_WALK_MPS = 1.35; // ~4.86 km/h pedestrian speed

let primaryProvider: RoutingProvider | null = null;

function getPrimaryProvider(): RoutingProvider {
  if (primaryProvider) return primaryProvider;
  if (env.ROUTING_PROVIDER === 'google' && env.GOOGLE_ROUTES_API_KEY) {
    primaryProvider = new GoogleRoutesProvider(env.GOOGLE_ROUTES_API_KEY);
  } else if (env.ROUTING_PROVIDER === 'osrm') {
    primaryProvider = new OsrmRoutesProvider(env.OSRM_BASE_URL);
  } else {
    primaryProvider = {
      name: 'fallback',
      async getDrivingRoute() {
        return null;
      },
      async getWalkingRoute() {
        return null;
      },
    };
  }
  return primaryProvider;
}

export function getActiveProviderMetadata() {
  const provider = getPrimaryProvider();
  return {
    provider: provider.name,
    trafficAware: provider.name === 'google',
    label:
      provider.name === 'google'
        ? 'Google Routes API (Traffic-Aware)'
        : provider.name === 'osrm'
          ? 'OpenStreetMap OSRM (Road Network Fallback)'
          : 'Route Segment Distance Estimate (Offline Fallback)',
  };
}

// Lightweight in-memory TTL cache to avoid hitting routing APIs on every GPS tick
interface CacheEntry {
  estimate: RouteEstimate;
  expiresAt: number;
}
const routeCache = new Map<string, CacheEntry>();

function quantize(v: number): string {
  return v.toFixed(4); // ~11m bucket
}

function getCached(key: string): RouteEstimate | null {
  const entry = routeCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    routeCache.delete(key);
    return null;
  }
  return entry.estimate;
}

function setCached(key: string, estimate: RouteEstimate, ttlSeconds: number) {
  if (routeCache.size > 2000) {
    // Simple eviction of oldest expired entries
    const now = Date.now();
    for (const [k, v] of routeCache) {
      if (now > v.expiresAt) routeCache.delete(k);
    }
  }
  routeCache.set(key, { estimate, expiresAt: Date.now() + ttlSeconds * 1000 });
}

export async function estimateDrivingEta(
  origin: LatLng,
  destination: LatLng,
  options?: {
    waypoints?: LatLng[];
    currentSpeedMps?: number | null;
    routeDistanceMeters?: number; // precomputed along-route distance for offline fallback
    skipNetwork?: boolean;
  },
): Promise<RouteEstimate> {
  const cacheKey = `drv:${quantize(origin.lat)},${quantize(origin.lng)}->${quantize(destination.lat)},${quantize(destination.lng)}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  if (!options?.skipNetwork) {
    const provider = getPrimaryProvider();
    const res = await provider.getDrivingRoute(origin, destination, options?.waypoints);
    if (res) {
      setCached(cacheKey, res, env.ETA_CACHE_TTL_SECONDS);
      return res;
    }
  }

  // Transparent road-distance estimate fallback (never claims traffic awareness)
  const baseDist =
    typeof options?.routeDistanceMeters === 'number' && options.routeDistanceMeters > 0
      ? options.routeDistanceMeters
      : haversineMeters(origin, destination);
  const roadDistanceMeters = Math.round(baseDist * ROAD_DETOUR_FACTOR);

  // Blend observed speed safely with typical urban bus speed (clamped to realistic 4–14 m/s)
  const speed =
    typeof options?.currentSpeedMps === 'number' && options.currentSpeedMps > 2.5
      ? Math.min(14, Math.max(4, options.currentSpeedMps * 0.6 + AVERAGE_CITY_BUS_MPS * 0.4))
      : AVERAGE_CITY_BUS_MPS;

  const estimate: RouteEstimate = {
    durationSeconds: Math.max(0, Math.round(roadDistanceMeters / speed)),
    distanceMeters: roadDistanceMeters,
    source: 'ROUTE_DISTANCE_ESTIMATE',
    trafficAware: false,
  };
  setCached(cacheKey, estimate, Math.min(env.ETA_CACHE_TTL_SECONDS, 8));
  return estimate;
}

export async function estimateWalkingEta(
  origin: LatLng,
  destination: LatLng,
  options?: { skipNetwork?: boolean },
): Promise<RouteEstimate> {
  const cacheKey = `wlk:${quantize(origin.lat)},${quantize(origin.lng)}->${quantize(destination.lat)},${quantize(destination.lng)}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  if (!options?.skipNetwork) {
    const provider = getPrimaryProvider();
    const res = await provider.getWalkingRoute(origin, destination);
    if (res) {
      setCached(cacheKey, res, 30);
      return res;
    }
  }

  const straight = haversineMeters(origin, destination);
  const roadDistanceMeters = Math.round(straight * 1.2);
  const estimate: RouteEstimate = {
    durationSeconds: Math.max(0, Math.round(roadDistanceMeters / AVERAGE_WALK_MPS)),
    distanceMeters: roadDistanceMeters,
    source: 'ROUTE_DISTANCE_ESTIMATE',
    trafficAware: false,
  };
  setCached(cacheKey, estimate, 20);
  return estimate;
}

export async function getWalkingNavigationRoute(
  origin: LatLng,
  destination: LatLng,
  options?: { skipNetwork?: boolean },
): Promise<RouteEstimate & { polyline: Array<[number, number]> }> {
  const est = await estimateWalkingEta(origin, destination, options);
  const polyline: Array<[number, number]> =
    est.polyline && est.polyline.length >= 2
      ? est.polyline
      : [
          [origin.lat, origin.lng],
          [destination.lat, destination.lng],
        ];
  return { ...est, polyline };
}

export async function computeRoutePolyline(stops: LatLng[]): Promise<Array<[number, number]> | null> {
  if (stops.length < 2) return null;
  const provider = getPrimaryProvider();
  const res = await provider.getDrivingRoute(stops[0], stops[stops.length - 1], stops.slice(1, -1));
  if (res?.polyline && res.polyline.length >= 2) {
    return res.polyline;
  }
  return null;
}

const inFlightPolylines = new Map<string, Promise<Array<[number, number]>>>();

/**
 * Ensures a route has real road-snapped polyline geometry stored in `polylineJson`.
 * Returns cached geometry if already computed; otherwise fetches via configured provider
 * (Google Routes API or OSRM) and persists it to the database/store.
 */
export async function ensureRoutePolyline(route: {
  id: string;
  polylineJson: string | null;
  stops: Array<{ latitude: number; longitude: number; sequenceOrder: number }>;
}): Promise<Array<[number, number]>> {
  const ordered = [...route.stops].sort((a, b) => a.sequenceOrder - b.sequenceOrder);
  const straightFallback = ordered.map((s) => [s.latitude, s.longitude] as [number, number]);

  if (route.polylineJson) {
    try {
      const parsed = JSON.parse(route.polylineJson) as Array<[number, number]>;
      // Only trust stored polyline if it actually contains road geometry (more points than raw stops)
      if (Array.isArray(parsed) && parsed.length > ordered.length) {
        return parsed;
      }
    } catch {
      // recompute below
    }
  }

  if (ordered.length < 2) return straightFallback;

  const existingPromise = inFlightPolylines.get(route.id);
  if (existingPromise) return existingPromise;

  const work = (async () => {
    try {
      const roadPoints = await computeRoutePolyline(
        ordered.map((s) => ({ lat: s.latitude, lng: s.longitude })),
      );
      if (roadPoints && roadPoints.length > ordered.length) {
        await prisma.route.update({
          where: { id: route.id },
          data: { polylineJson: JSON.stringify(roadPoints) },
        });
        return roadPoints;
      }
      return straightFallback;
    } finally {
      inFlightPolylines.delete(route.id);
    }
  })();

  inFlightPolylines.set(route.id, work);
  return work;
}

const PRECOMPUTE_ROUTE_CODES = new Set(['RT-OMR-TO', 'RT-OMR-FROM', 'RT-GST-TO']);

export async function ensureAllRoutePolylines(): Promise<void> {
  const routes = await prisma.route.findMany({
    where: { isActive: true },
    include: { stops: { orderBy: { sequenceOrder: 'asc' } } },
  });
  // Precompute only primary live corridors at boot to avoid bursting public OSRM rate limits;
  // all other routes compute and cache their real road polyline lazily when selected.
  const priority = routes.filter((r) => PRECOMPUTE_ROUTE_CODES.has(r.routeCode));
  await Promise.all(
    priority.map(async (r) => {
      const pts = await ensureRoutePolyline(r);
      console.log(`Route ${r.routeCode} road geometry ready (${pts.length} points).`);
    }),
  );
  console.log(`Total active routes loaded: ${routes.length} (additional routes fetch road geometry on demand).`);
}
