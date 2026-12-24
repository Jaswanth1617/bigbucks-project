import type { TransitMapProps } from './types';
import { LeafletMapView } from './LeafletMapView';
import { GoogleMapView } from './GoogleMapView';

const MAP_PROVIDER = import.meta.env.VITE_MAP_PROVIDER || 'leaflet';
const GOOGLE_MAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

export function TransitMap(props: TransitMapProps) {
  if (MAP_PROVIDER === 'google' && GOOGLE_MAPS_KEY) {
    return <GoogleMapView {...props} apiKey={GOOGLE_MAPS_KEY} />;
  }
  return <LeafletMapView {...props} />;
}

export function getActiveMapProviderLabel(): string {
  if (MAP_PROVIDER === 'google' && GOOGLE_MAPS_KEY) {
    return 'Google Maps JavaScript API';
  }
  return 'OpenStreetMap + Leaflet (Development Fallback)';
}
