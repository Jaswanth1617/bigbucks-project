import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bus,
  GraduationCap,
  BookOpen,
  UserCheck,
  Radio,
  CheckCircle2,
  Clock,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { TransitMap } from '../../components/map/MapProvider';
import { Card, Skeleton } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { apiRequest, ApiError } from '../../lib/api';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import { formatRelativeTime } from '../../lib/format';
import type { LiveBus, TransitRoute } from '../../types';

interface OverviewResponse {
  stats: {
    totalBuses: number;
    activeBuses: number;
    totalStudents: number;
    totalTeachers: number;
    totalDrivers: number;
    currentlyActiveBuses: number;
    completedTrips: number;
    activeWaitRequests: number;
  };
  routing: { label: string; trafficAware: boolean };
  liveTrips: LiveBus[];
  recentTrips: Array<{
    id: string;
    busNumber: string;
    busName: string;
    driverName: string;
    routeCode: string;
    routeName: string;
    status: string;
    isSimulated: boolean;
    startedAt: string | null;
    endedAt: string | null;
  }>;
  recentWaitRequests: Array<{
    id: string;
    busNumber: string;
    busName: string;
    stopName: string;
    studentName: string;
    registrationNumber: string;
    status: string;
    studentWalkEtaSecs: number;
    createdAt: string;
  }>;
}

export function AdminOverviewPage() {
  const { socket } = useSocket();
  const { notify } = useToast();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [routes, setRoutes] = useState<TransitRoute[]>([]);
  const [loading, setLoading] = useState(true);
  const [pruning, setPruning] = useState(false);

  const load = useCallback(async () => {
    try {
      const [ov, rt] = await Promise.all([
        apiRequest<OverviewResponse>('/admin/overview'),
        apiRequest<{ routes: TransitRoute[] }>('/admin/routes'),
      ]);
      setData(ov);
      setRoutes(rt.routes);
    } catch (err) {
      notify('error', 'Failed to load admin overview', err instanceof ApiError ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!socket) return;
    const onBusLoc = (payload: LiveBus) => {
      setData((prev) => {
        if (!prev) return prev;
        const idx = prev.liveTrips.findIndex((t) => t.tripId === payload.tripId);
        const updated = { ...payload, gpsAgeSeconds: 0, isGpsStale: false };
        const next = idx === -1 ? [updated, ...prev.liveTrips] : prev.liveTrips.map((t, i) => (i === idx ? updated : t));
        return { ...prev, liveTrips: next };
      });
    };
    const onRefresh = () => void load();
    socket.on('bus:location', onBusLoc);
    socket.on('trip:status', onRefresh);
    socket.on('wait:admin', onRefresh);
    return () => {
      socket.off('bus:location', onBusLoc);
      socket.off('trip:status', onRefresh);
      socket.off('wait:admin', onRefresh);
    };
  }, [socket, load]);

  const handlePrune = async () => {
    setPruning(true);
    try {
      const res = await apiRequest<{ deleted: number; retentionDays: number }>('/admin/maintenance/prune-gps', { method: 'POST' });
      notify('success', 'GPS retention cleanup complete', `Removed ${res.deleted} records older than ${res.retentionDays} days.`);
    } catch (err) {
      notify('error', 'Cleanup failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setPruning(false);
    }
  };

  if (loading || !data) {
    return (
      <AppShell title="Admin Overview">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      </AppShell>
    );
  }

  const kpis = [
    { label: 'Total Buses', value: data.stats.totalBuses, sub: `${data.stats.activeBuses} active`, icon: Bus, to: '/admin/buses' },
    { label: 'Currently Active Trips', value: data.stats.currentlyActiveBuses, sub: 'live on road', icon: Radio, to: '/admin/trips' },
    { label: 'Students', value: data.stats.totalStudents, sub: 'registered', icon: GraduationCap, to: '/admin/users' },
    { label: 'Teachers', value: data.stats.totalTeachers, sub: 'authorised', icon: BookOpen, to: '/admin/users' },
    { label: 'Drivers', value: data.stats.totalDrivers, sub: 'assigned fleet', icon: UserCheck, to: '/admin/users' },
    { label: 'Completed Trips', value: data.stats.completedTrips, sub: 'all time', icon: CheckCircle2, to: '/admin/trips' },
    { label: 'Active Wait Requests', value: data.stats.activeWaitRequests, sub: 'pending now', icon: Clock, to: '/admin/wait-requests' },
  ];

  return (
    <AppShell
      title="Transport Command Overview"
      subtitle={`Routing engine: ${data.routing.label}`}
      actions={
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" loading={pruning} icon={<Trash2 className="h-3.5 w-3.5" />} onClick={handlePrune}>
            <span className="hidden sm:inline">Prune GPS History</span>
          </Button>
          <Button variant="secondary" size="sm" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={() => void load()}>
            Refresh
          </Button>
        </div>
      }
    >
      {/* KPI grid */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <Link
              key={k.label}
              to={k.to}
              className="group rounded-2xl border border-[#ECE8F6] bg-white p-4 shadow-[0_6px_18px_-12px_rgba(109,40,217,0.12)] transition-all hover:border-[#7C3AED]"
            >
              <div className="flex items-center justify-between">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F3EEFF] text-[#7C3AED]">
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 text-2xl font-extrabold tracking-tight text-[#1E1B4B]">{k.value}</p>
              <p className="mt-0.5 text-[11px] font-semibold text-[#475569]">{k.label}</p>
              <p className="text-[10px] text-[#64748B]">{k.sub}</p>
            </Link>
          );
        })}
      </div>

      {/* Live Fleet Map */}
      <div className="mb-5">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#1E1B4B]">Live Fleet Map</h2>
          <Link to="/admin/trips" className="text-xs font-semibold text-[#7C3AED] hover:underline">
            Open trip monitor →
          </Link>
        </div>
        <TransitMap
          polylines={routes.map((r) => ({ id: r.id, color: r.colorHex, points: r.polyline, weight: 3.5, opacity: 0.75 }))}
          stops={routes.flatMap((r) =>
            r.stops.map((s) => ({
              id: s.id,
              stopName: s.stopName,
              sequenceOrder: s.sequenceOrder,
              lat: s.latitude,
              lng: s.longitude,
              routeCode: r.routeCode,
              routeColor: r.colorHex,
            })),
          )}
          buses={data.liveTrips
            .filter((t) => t.lat !== null && t.lng !== null)
            .map((t) => ({
              tripId: t.tripId,
              busId: t.busId,
              busNumber: t.busNumber,
              busName: t.busName,
              routeId: t.routeId,
              routeCode: t.routeCode,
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

      {/* Tables Row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card padded={false} className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#F0ECF8] px-5 py-3.5">
            <h3 className="text-sm font-bold text-[#1E1B4B]">Recent Trips</h3>
            <Link to="/admin/trips" className="text-xs font-semibold text-[#7C3AED] hover:underline">View all</Link>
          </div>
          {data.recentTrips.length === 0 ? (
            <p className="p-6 text-center text-xs text-[#64748B]">No trips recorded yet. Sign in as a driver to start a trip.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FCFBFF] text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-4 py-2.5">Bus</th>
                    <th className="px-4 py-2.5">Driver</th>
                    <th className="px-4 py-2.5">Route</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F4F0FA]">
                  {data.recentTrips.map((t) => (
                    <tr key={t.id} className="hover:bg-[#FCFBFF]">
                      <td className="px-4 py-3 font-semibold text-[#1E1B4B]">
                        {t.busNumber}
                        {t.isSimulated && <Badge tone="amber" className="ml-1.5">SIM</Badge>}
                      </td>
                      <td className="px-4 py-3 text-[#475569]">{t.driverName}</td>
                      <td className="px-4 py-3 text-[#475569]">{t.routeCode}</td>
                      <td className="px-4 py-3">
                        <Badge tone={t.status === 'ACTIVE' ? 'green' : t.status === 'PAUSED' ? 'amber' : 'slate'}>
                          {t.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card padded={false} className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#F0ECF8] px-5 py-3.5">
            <h3 className="text-sm font-bold text-[#1E1B4B]">Recent Wait Requests</h3>
            <Link to="/admin/wait-requests" className="text-xs font-semibold text-[#7C3AED] hover:underline">View all</Link>
          </div>
          {data.recentWaitRequests.length === 0 ? (
            <p className="p-6 text-center text-xs text-[#64748B]">No wait requests submitted yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FCFBFF] text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-4 py-2.5">Student</th>
                    <th className="px-4 py-2.5">Bus / Stop</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">When</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F4F0FA]">
                  {data.recentWaitRequests.map((w) => (
                    <tr key={w.id} className="hover:bg-[#FCFBFF]">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#1E1B4B]">{w.studentName}</p>
                        <p className="text-[10px] text-[#64748B]">{w.registrationNumber}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#4C1D95]">{w.busNumber}</p>
                        <p className="text-[10px] text-[#64748B]">{w.stopName}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          tone={
                            w.status === 'ACCEPTED'
                              ? 'green'
                              : w.status === 'PENDING'
                                ? 'blue'
                                : w.status === 'DECLINED'
                                  ? 'amber'
                                  : 'slate'
                          }
                        >
                          {w.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-[#64748B]">{formatRelativeTime(w.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
