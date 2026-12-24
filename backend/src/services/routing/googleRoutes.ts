import type { LatLng } from '../../lib/geo.js';
import type { RouteEstimate, RoutingProvider } from './types.js';

function decodeGooglePolyline(encoded: string): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

export class GoogleRoutesProvider implements RoutingProvider {
  readonly name = 'google' as const;
  private readonly apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  private async compute(
    origin: LatLng,
    destination: LatLng,
    travelMode: 'DRIVE' | 'WALK',
    waypoints?: LatLng[],
  ): Promise<RouteEstimate | null> {
    if (!this.apiKey) return null;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    try {
      const body: Record<string, unknown> = {
        origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
        destination: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } },
        travelMode,
        computeAlternativeRoutes: true,
      };
      if (travelMode === 'DRIVE') {
        body.routingPreference = 'TRAFFIC_AWARE';
      }
      if (waypoints && waypoints.length > 0) {
        body.intermediates = waypoints.map((wp) => ({
          location: { latLng: { latitude: wp.lat, longitude: wp.lng } },
        }));
      }

      const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': this.apiKey,
          'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) return null;
      const data = (await res.json()) as {
        routes?: Array<{
          duration?: string;
          distanceMeters?: number;
          polyline?: { encodedPolyline?: string };
        }>;
      };
      if (!data.routes?.length) return null;
      // Always pick the shortest possible arrival route (minimum duration, tie-break by distance)
      const parseDur = (d?: string) => (d ? Math.max(0, Math.round(parseFloat(d.replace('s', '')))) : Infinity);
      const route = [...data.routes].sort(
        (a, b) =>
          parseDur(a.duration) - parseDur(b.duration) ||
          (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity),
      )[0];
      if (!route?.duration || typeof route.distanceMeters !== 'number') return null;

      const durationSeconds = parseDur(route.duration);
      return {
        durationSeconds,
        distanceMeters: route.distanceMeters,
        source: 'GOOGLE_ROUTES_TRAFFIC',
        trafficAware: travelMode === 'DRIVE',
        polyline: route.polyline?.encodedPolyline
          ? decodeGooglePolyline(route.polyline.encodedPolyline)
          : undefined,
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  getDrivingRoute(origin: LatLng, destination: LatLng, waypoints?: LatLng[]): Promise<RouteEstimate | null> {
    return this.compute(origin, destination, 'DRIVE', waypoints);
  }

  getWalkingRoute(origin: LatLng, destination: LatLng): Promise<RouteEstimate | null> {
    return this.compute(origin, destination, 'WALK');
  }
}
