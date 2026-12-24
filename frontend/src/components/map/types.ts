export interface MapMarkerBus {
  tripId: string;
  busId: string;
  busNumber: string;
  busName: string;
  routeId: string;
  routeCode?: string;
  routeColor?: string;
  lat: number;
  lng: number;
  heading?: number | null;
  speedMps?: number | null;
  status?: 'FIRST' | 'APPROACHING' | 'PASSED' | 'WRONG_DIRECTION' | 'STALE' | 'PAUSED' | 'OTHER';
  etaLabel?: string;
  isSimulated?: boolean;
  lastLocationAt?: string | null;
  nextStopName?: string | null;
}

export interface MapStopMarker {
  id: string;
  stopName: string;
  sequenceOrder: number;
  lat: number;
  lng: number;
  routeId?: string;
  routeCode?: string;
  routeColor?: string;
  landmark?: string | null;
  isSelected?: boolean;
  isPassed?: boolean;
  isNext?: boolean;
}

export interface MapPolyline {
  id: string;
  color: string;
  points: Array<[number, number]>;
  dashed?: boolean;
  weight?: number;
  opacity?: number;
}

export interface TransitMapProps {
  center?: [number, number];
  zoom?: number;
  polylines?: MapPolyline[];
  stops?: MapStopMarker[];
  buses?: MapMarkerBus[];
  userLocation?: { lat: number; lng: number; accuracyMeters?: number | null } | null;
  focusPoint?: { lat: number; lng: number; zoom?: number } | null;
  onStopClick?: (stop: MapStopMarker) => void;
  onBusClick?: (bus: MapMarkerBus) => void;
  onMapClick?: (lat: number, lng: number) => void;
  heightClass?: string;
  showLegend?: boolean;
}
