import type { LatLng } from '../../lib/geo.js';

export type RouteEtaSource =
  | 'GOOGLE_ROUTES_TRAFFIC'
  | 'OSRM_ROAD_NETWORK'
  | 'ROUTE_DISTANCE_ESTIMATE'
  | 'UNAVAILABLE';

export interface RouteEstimate {
  durationSeconds: number;
  distanceMeters: number;
  source: RouteEtaSource;
  trafficAware: boolean;
  polyline?: Array<[number, number]>; // [lat, lng]
}

export interface RoutingProvider {
  readonly name: 'google' | 'osrm' | 'fallback';
  getDrivingRoute(origin: LatLng, destination: LatLng, waypoints?: LatLng[]): Promise<RouteEstimate | null>;
  getWalkingRoute(origin: LatLng, destination: LatLng): Promise<RouteEstimate | null>;
}
