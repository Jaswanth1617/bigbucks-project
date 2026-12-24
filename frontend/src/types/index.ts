export type UserRole = 'ADMIN' | 'DRIVER' | 'STUDENT' | 'TEACHER';

export interface AuthUser {
  id: string;
  role: UserRole;
  displayName: string;
  email: string | null;
  phone: string | null;
  mustChangePassword: boolean;
  profile: Record<string, unknown>;
}

export interface RouteStop {
  id: string;
  routeId: string;
  stopName: string;
  landmark: string | null;
  latitude: number;
  longitude: number;
  sequenceOrder: number;
  expectedOffsetMins: number | null;
  routeCode?: string;
  routeName?: string;
  routeDirection?: string;
  routeColor?: string;
  distanceMeters?: number | null;
}

export interface TransitRoute {
  id: string;
  routeCode: string;
  name: string;
  description: string | null;
  direction: 'TO_COLLEGE' | 'FROM_COLLEGE' | 'LOOP' | string;
  colorHex: string;
  isActive?: boolean;
  polyline: Array<[number, number]>;
  stops: RouteStop[];
  buses?: Array<{ id: string; busNumber: string; busName: string; capacity?: number; isActive?: boolean }>;
}

export interface LiveBus {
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
  status: string;
  isSimulated: boolean;
  lat: number | null;
  lng: number | null;
  speedMps: number | null;
  heading: number | null;
  accuracyMeters: number | null;
  lastLocationAt: string | null;
  gpsAgeSeconds: number | null;
  isGpsStale: boolean;
  passedStopSequence: number;
  nextStopName: string | null;
  startedAt: string | null;
}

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
  etaSource: 'GOOGLE_ROUTES_TRAFFIC' | 'OSRM_ROAD_NETWORK' | 'ROUTE_DISTANCE_ESTIMATE' | 'UNAVAILABLE';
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

export interface StopArrivalsResponse {
  stop: {
    id: string;
    stopName: string;
    landmark: string | null;
    latitude: number;
    longitude: number;
    sequenceOrder: number;
    routeId: string;
    routeCode: string;
    routeName: string;
    routeDirection: string;
    routeColor: string;
  };
  computedAt: string;
  firstArriving: EvaluatedBusArrival | null;
  upcoming: EvaluatedBusArrival[];
  other: EvaluatedBusArrival[];
}

export interface WaitRequestRecord {
  id: string;
  tripId: string;
  busId: string;
  busNumber: string;
  busName: string;
  stopId: string;
  stopName: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED';
  studentWalkEtaSecs: number;
  busEtaAtRequestSecs: number;
  requestedWaitSeconds: number;
  driverNote?: string | null;
  respondedAt?: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface WaitEligibilityResponse {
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
  activeRequest?: WaitRequestRecord;
  cooldownRemainingSeconds?: number;
}
