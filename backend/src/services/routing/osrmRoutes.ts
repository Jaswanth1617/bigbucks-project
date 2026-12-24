import type { LatLng } from '../../lib/geo.js';
import type { RouteEstimate, RoutingProvider } from './types.js';

export class OsrmRoutesProvider implements RoutingProvider {
  readonly name = 'osrm' as const;
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  private async fetchRoute(
    profile: 'driving' | 'foot',
    points: LatLng[],
  ): Promise<RouteEstimate | null> {
    if (points.length < 2) return null;

    const coords = points.map((p) => `${p.lng},${p.lat}`).join(';');
    const url = `${this.baseUrl}/route/v1/${profile}/${coords}?overview=full&geometries=geojson&alternatives=true`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);

    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        code?: string;
        routes?: Array<{
          duration: number;
          distance: number;
          geometry?: { coordinates: Array<[number, number]> };
        }>;
      };
      if (data.code !== 'Ok' || !data.routes?.length) return null;
      // Always pick the shortest possible arrival route (lowest duration, tie-break by distance)
      const route = [...data.routes].sort(
        (a, b) => a.duration - b.duration || a.distance - b.distance,
      )[0];
      return {
        durationSeconds: Math.max(0, Math.round(route.duration)),
        distanceMeters: Math.round(route.distance),
        source: 'OSRM_ROAD_NETWORK',
        trafficAware: false,
        polyline: route.geometry?.coordinates.map(([lng, lat]) => [lat, lng]),
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  getDrivingRoute(origin: LatLng, destination: LatLng, waypoints?: LatLng[]): Promise<RouteEstimate | null> {
    return this.fetchRoute('driving', [origin, ...(waypoints ?? []), destination]);
  }

  getWalkingRoute(origin: LatLng, destination: LatLng): Promise<RouteEstimate | null> {
    return this.fetchRoute('foot', [origin, destination]);
  }
}
