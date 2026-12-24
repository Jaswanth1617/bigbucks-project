import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Square, ExternalLink } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { TransitMap } from '../../components/map/MapProvider';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { apiRequest } from '../../lib/api';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import { formatRelativeTime, formatSpeedKmh } from '../../lib/format';
import type { TransitRoute } from '../../types';

interface TripRow {
  id: string;
  busId: string;
  busNumber: string;
  busName: string;
  driverName: string;
  routeId: string;
  routeCode: string;
  routeName: string;
  routeColor: string;
  status: string;
  isSimulated: boolean;
  lat: number | null;
  lng: number | null;
  speedMps: number | null;
  lastLocationAt: string | null;
  isGpsStale: boolean;
  nextStopName: string | null;
  waitRequestCount: number;
  locationPoints: number;
  startedAt: string | null;
  endedAt: string | null;
}

export function ActiveTripsPage() {
  const { socket } = useSocket();
  const { notify } = useToast();
  const [trips, setTrips] = useState<TripRow[]>([]);
  const [routes, setRoutes] = useState<TransitRoute[]>([]);
  const [filter, setFilter] = useState<'ALL' | 'ACTIVE' | 'PAUSED' | 'COMPLETED'>('ALL');

  const load = useCallback(async () => {
    const qs = filter === 'ALL' ? '' : `?status=${filter}`;
    const [t, r] = await Promise.all([
      apiRequest<{ trips: TripRow[] }>(`/admin/trips${qs}`),
      apiRequest<{ routes: TransitRoute[] }>('/admin/routes'),
    ]);
    setTrips(t.trips);
    setRoutes(r.routes);
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!socket) return;
    const onUpdate = () => void load();
    socket.on('bus:location', onUpdate);
    socket.on('trip:status', onUpdate);
    return () => {
      socket.off('bus:location', onUpdate);
      socket.off('trip:status', onUpdate);
    };
  }, [socket, load]);

  const forceEnd = async (tripId: string) => {
    if (!window.confirm('End this active trip? GPS sharing will stop immediately.')) return;
    await apiRequest(`/admin/trips/${tripId}/end`, { method: 'POST' });
    notify('info', 'Trip ended');
    await load();
  };

  const activeBuses = trips.filter((t) => (t.status === 'ACTIVE' || t.status === 'PAUSED') && t.lat !== null && t.lng !== null);

  return (
    <AppShell
      title="Active Trip Monitor"
      subtitle="Live oversight of all running, paused, and completed trips"
      actions={
        <Button variant="secondary" size="sm" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={() => void load()}>
          Refresh
        </Button>
      }
    >
      <div className="mb-5">
        <TransitMap
          polylines={routes.map((r) => ({ id: r.id, color: r.colorHex, points: r.polyline, weight: 3.5, opacity: 0.7 }))}
          buses={activeBuses.map((t) => ({
            tripId: t.id,
            busId: t.busId,
            busNumber: t.busNumber,
            busName: t.busName,
            routeId: t.routeId,
            routeColor: t.routeColor,
            lat: t.lat!,
            lng: t.lng!,
            speedMps: t.speedMps,
            status: t.status === 'PAUSED' ? 'PAUSED' : t.isGpsStale ? 'STALE' : 'FIRST',
            isSimulated: t.isSimulated,
            lastLocationAt: t.lastLocationAt,
            nextStopName: t.nextStopName,
          }))}
          heightClass="map-height-admin"
        />
      </div>

      <div className="mb-3 inline-flex rounded-xl border border-[#ECE8F6] bg-white p-1">
        {(['ALL', 'ACTIVE', 'PAUSED', 'COMPLETED'] as const).map((st) => (
          <button
            key={st}
            onClick={() => setFilter(st)}
            className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
              filter === st ? 'bg-[#7C3AED] text-white' : 'text-[#475569] hover:bg-[#FAFAFE]'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      <Card padded={false} className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#F0ECF8] bg-[#FCFBFF] text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-4 py-3">Bus</th>
                <th className="px-4 py-3">Driver / Route</th>
                <th className="px-4 py-3">Next Stop / Speed</th>
                <th className="px-4 py-3">Last GPS</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F4F0FA]">
              {trips.map((t) => (
                <tr key={t.id} className="hover:bg-[#FCFBFF]">
                  <td className="px-4 py-3">
                    <p className="font-bold text-[#1E1B4B]">{t.busNumber}</p>
                    <p className="text-[10px] text-[#64748B]">{t.busName}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-[#1E1B4B]">{t.driverName}</p>
                    <p className="text-[10px] text-[#64748B]">{t.routeCode} · {t.routeName}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-[#1E1B4B]">{t.nextStopName || '—'}</p>
                    <p className="text-[10px] text-[#64748B]">{formatSpeedKmh(t.speedMps)} · {t.locationPoints} pts</p>
                  </td>
                  <td className="px-4 py-3 text-[#475569]">
                    <div>
                      {t.lastLocationAt ? formatRelativeTime(t.lastLocationAt) : 'None'}
                      {t.isGpsStale && <Badge tone="amber" className="ml-1.5">Stale</Badge>}
                    </div>
                    {t.lat !== null && t.lng !== null && (
                      <a
                        href={`https://www.google.com/maps?q=${t.lat},${t.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-0.5 inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-[#7C3AED] hover:underline"
                      >
                        {t.lat.toFixed(4)}, {t.lng.toFixed(4)} <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      <Badge tone={t.status === 'ACTIVE' ? 'green' : t.status === 'PAUSED' ? 'amber' : 'slate'}>
                        {t.status}
                      </Badge>
                      {t.isSimulated && <Badge tone="amber">SIM</Badge>}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {(t.status === 'ACTIVE' || t.status === 'PAUSED') && (
                      <Button size="sm" variant="outline" icon={<Square className="h-3 w-3" />} onClick={() => forceEnd(t.id)}>
                        End
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </AppShell>
  );
}
