export function formatDistance(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || Number.isNaN(meters)) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatSpeedKmh(speedMps: number | null | undefined): string {
  if (speedMps === null || speedMps === undefined || Number.isNaN(speedMps)) return '—';
  return `${Math.round(speedMps * 3.6)} km/h`;
}

export function formatSecondsShort(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return '—';
  if (seconds <= 35) return 'Arriving now';
  const mins = Math.max(1, Math.round(seconds / 60));
  return mins === 1 ? '1 min' : `${mins} mins`;
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const diffSec = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 5) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatEtaSourceLabel(source?: string): string {
  switch (source) {
    case 'GOOGLE_ROUTES_TRAFFIC':
      return 'Traffic-aware road ETA';
    case 'OSRM_ROAD_NETWORK':
      return 'Road-network ETA';
    case 'ROUTE_DISTANCE_ESTIMATE':
      return 'Route distance estimate';
    default:
      return 'Unavailable';
  }
}

export function directionLabel(dir?: string): string {
  switch (dir) {
    case 'TO_COLLEGE':
      return "To St. Joseph's";
    case 'FROM_COLLEGE':
      return "From St. Joseph's";
    case 'LOOP':
      return 'Campus Loop';
    default:
      return dir || 'Route';
  }
}
