import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Square,
  Navigation,
  MapPin,
  Gauge,
  Radio,
  AlertTriangle,
  Clock,
  CheckCircle2,
  XCircle,
  FlaskConical,
  Bus,
  Share2,
  ExternalLink,
} from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { TransitMap } from '../../components/map/MapProvider';
import { Card, EmptyState, Skeleton } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { apiRequest, ApiError } from '../../lib/api';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import { formatRelativeTime, formatSecondsShort, formatSpeedKmh, directionLabel } from '../../lib/format';
import type { RouteStop, WaitRequestRecord } from '../../types';

interface DriverDashboardData {
  assigned: boolean;
  bus: {
    id: string;
    busNumber: string;
    busName: string;
    registrationPlate: string | null;
    capacity: number;
    isActive: boolean;
  } | null;
  route: {
    id: string;
    routeCode: string;
    name: string;
    direction: string;
    colorHex: string;
    polyline: Array<[number, number]>;
    stops: RouteStop[];
  } | null;
  activeTrip: {
    id: string;
    status: 'ACTIVE' | 'PAUSED' | 'COMPLETED';
    isSimulated: boolean;
    simulationRunning: boolean;
    startedAt: string | null;
    lastLat: number | null;
    lastLng: number | null;
    lastSpeedMps: number | null;
    lastHeading: number | null;
    lastAccuracyMeters: number | null;
    lastLocationAt: string | null;
    lastSource: string | null;
    passedStopSequence: number;
    nextStop: { id: string; stopName: string; sequenceOrder: number } | null;
    nextStopEtaSeconds: number | null;
    stopsRemaining: number;
  } | null;
  waitRequests: WaitRequestRecord[];
  allowSimulationMode: boolean;
  gpsStaleSeconds: number;
}

export function DriverDashboard() {
  const { socket } = useSocket();
  const { notify } = useToast();

  const [data, setData] = useState<DriverDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  const [gpsPermission, setGpsPermission] = useState<'unknown' | 'granted' | 'denied' | 'error'>('unknown');
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [trackingLive, setTrackingLive] = useState(false);
  const watchIdRef = useRef<number | null>(null);
  const lastSendRef = useRef<number>(0);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await apiRequest<DriverDashboardData>('/driver/dashboard');
      setData(res);
    } catch (err) {
      notify('error', 'Failed to load driver console', err instanceof ApiError ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  // Stop browser geolocation watcher cleanly
  const stopGpsWatch = useCallback(() => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setTrackingLive(false);
  }, []);

  // Start browser geolocation watcher (~5s throttled send)
  const startGpsWatch = useCallback(
    (tripId: string) => {
      if (!navigator.geolocation) {
        setGpsPermission('error');
        setGpsError('Geolocation is not supported on this device/browser.');
        return;
      }
      stopGpsWatch();
      setGpsError(null);

      const sendPosition = (pos: GeolocationPosition) => {
        const now = Date.now();
        if (now - lastSendRef.current < 4500) return;
        lastSendRef.current = now;

        setGpsPermission('granted');
        setTrackingLive(true);
        const payload = {
          tripId,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          speedMps: pos.coords.speed !== null && pos.coords.speed >= 0 ? pos.coords.speed : null,
          heading: pos.coords.heading !== null && !Number.isNaN(pos.coords.heading) ? pos.coords.heading : null,
          accuracyMeters: pos.coords.accuracy ?? null,
          source: 'GPS' as const,
        };

        if (socket?.connected) {
          socket.emit('driver:location', payload, (ack: { ok?: boolean }) => {
            if (!ack?.ok) {
              // REST fallback if socket ack fails
              void apiRequest(`/driver/trips/${tripId}/location`, {
                method: 'POST',
                body: JSON.stringify(payload),
              }).catch(() => {});
            }
          });
        } else {
          void apiRequest(`/driver/trips/${tripId}/location`, {
            method: 'POST',
            body: JSON.stringify(payload),
          }).catch(() => {});
        }
      };

      const id = navigator.geolocation.watchPosition(
        sendPosition,
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            setGpsPermission('denied');
            setGpsError('GPS permission is disabled. Enable location access in your browser to share live bus position.');
          } else {
            setGpsPermission('error');
            setGpsError('Unable to read GPS signal. Move to an open area or check device location services.');
          }
          setTrackingLive(false);
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 3000 },
      );
      watchIdRef.current = id;
    },
    [socket, stopGpsWatch],
  );

  // Resume watching automatically if driver reloads while real GPS trip is ACTIVE
  useEffect(() => {
    const trip = data?.activeTrip;
    if (trip && trip.status === 'ACTIVE' && !trip.isSimulated && !trackingLive && watchIdRef.current === null) {
      startGpsWatch(trip.id);
    }
    if (!trip || trip.status !== 'ACTIVE') {
      stopGpsWatch();
    }
    return () => {};
  }, [data?.activeTrip?.id, data?.activeTrip?.status, data?.activeTrip?.isSimulated]);

  // Cleanup watcher on unmount
  useEffect(() => () => stopGpsWatch(), [stopGpsWatch]);

  // Real-time Socket.IO listener for targeted wait requests & simulated location updates
  useEffect(() => {
    if (!socket) return;

    const onWaitRequest = (req: WaitRequestRecord) => {
      setData((prev) =>
        prev
          ? {
              ...prev,
              waitRequests: [req, ...prev.waitRequests.filter((w) => w.id !== req.id)],
            }
          : prev,
      );
      notify('info', 'Student Wait Request', `A student is approaching ${req.stopName} (~${Math.max(1, Math.round(req.studentWalkEtaSecs / 60))} min walk).`);
    };

    const onBusLocation = (loc: {
      busId: string;
      tripId: string;
      lat: number;
      lng: number;
      speedMps: number | null;
      heading: number | null;
      accuracyMeters: number | null;
      recordedAt: string;
      source: string;
      passedStopSequence: number;
      nextStopName: string | null;
      stopsRemaining: number | null;
      isSimulated: boolean;
    }) => {
      setData((prev) => {
        if (!prev?.activeTrip || prev.activeTrip.id !== loc.tripId) return prev;
        return {
          ...prev,
          activeTrip: {
            ...prev.activeTrip,
            lastLat: loc.lat,
            lastLng: loc.lng,
            lastSpeedMps: loc.speedMps,
            lastHeading: loc.heading,
            lastAccuracyMeters: loc.accuracyMeters,
            lastLocationAt: loc.recordedAt,
            lastSource: loc.source,
            isSimulated: loc.isSimulated,
            passedStopSequence: loc.passedStopSequence,
            stopsRemaining: loc.stopsRemaining ?? prev.activeTrip.stopsRemaining,
            nextStop: loc.nextStopName
              ? { id: prev.activeTrip.nextStop?.id ?? '', stopName: loc.nextStopName, sequenceOrder: loc.passedStopSequence + 1 }
              : null,
          },
        };
      });
    };

    socket.on('wait:request', onWaitRequest);
    socket.on('bus:location', onBusLocation);
    return () => {
      socket.off('wait:request', onWaitRequest);
      socket.off('bus:location', onBusLocation);
    };
  }, [socket, notify]);

  // Periodic refresh to sync next-stop ETA and expired requests
  useEffect(() => {
    const t = setInterval(() => void loadDashboard(), 15000);
    return () => clearInterval(t);
  }, [loadDashboard]);

  const handleStartTrip = async (simulated = false) => {
    setActionLoading(true);
    try {
      const res = await apiRequest<{ trip: { id: string } }>('/driver/trips/start', {
        method: 'POST',
        body: JSON.stringify({ isSimulated: simulated }),
      });
      await loadDashboard();
      if (simulated) {
        await apiRequest(`/driver/trips/${res.trip.id}/simulate/start`, {
          method: 'POST',
          body: JSON.stringify({ speedKmh: 38, startProgressFraction: 0 }),
        });
        notify('info', 'Simulated trip started', 'Clearly labelled dev GPS simulation is now broadcasting along your route.');
      } else {
        startGpsWatch(res.trip.id);
        notify('success', 'Trip started', 'Live GPS sharing is now active.');
      }
      await loadDashboard();
    } catch (err) {
      notify('error', 'Failed to start trip', err instanceof ApiError ? err.message : undefined);
    } finally {
      setActionLoading(false);
    }
  };

  const handleTripAction = async (action: 'pause' | 'resume' | 'end') => {
    if (!data?.activeTrip) return;
    setActionLoading(true);
    try {
      await apiRequest(`/driver/trips/${data.activeTrip.id}/${action}`, { method: 'POST' });
      if (action === 'pause' || action === 'end') {
        stopGpsWatch();
      } else if (action === 'resume' && !data.activeTrip.isSimulated) {
        startGpsWatch(data.activeTrip.id);
      }
      notify(
        action === 'end' ? 'info' : 'success',
        action === 'pause' ? 'Trip paused' : action === 'resume' ? 'Trip resumed' : 'Trip ended — GPS sharing stopped',
      );
      await loadDashboard();
    } catch (err) {
      notify('error', `Failed to ${action} trip`, err instanceof ApiError ? err.message : undefined);
    } finally {
      setActionLoading(false);
    }
  };

  const handleToggleSim = async () => {
    if (!data?.activeTrip) return;
    setActionLoading(true);
    try {
      if (data.activeTrip.simulationRunning) {
        await apiRequest(`/driver/trips/${data.activeTrip.id}/simulate/stop`, { method: 'POST' });
        notify('info', 'Simulation stopped');
      } else {
        stopGpsWatch();
        await apiRequest(`/driver/trips/${data.activeTrip.id}/simulate/start`, {
          method: 'POST',
          body: JSON.stringify({ speedKmh: 38, startProgressFraction: 0 }),
        });
        notify('info', 'Dev simulation started', 'Simulated GPS positions are clearly marked SIM.');
      }
      await loadDashboard();
    } catch (err) {
      notify('error', 'Simulation error', err instanceof ApiError ? err.message : undefined);
    } finally {
      setActionLoading(false);
    }
  };

  const handleRespondWait = async (reqId: string, action: 'ACCEPT' | 'DECLINE') => {
    try {
      const res = await apiRequest<{ waitRequest: WaitRequestRecord }>(`/driver/wait-requests/${reqId}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              waitRequests: prev.waitRequests.map((w) => (w.id === reqId ? res.waitRequest : w)),
            }
          : prev,
      );
      notify('success', action === 'ACCEPT' ? 'Request acknowledged' : 'Marked as cannot wait');
    } catch (err) {
      notify('error', 'Response failed', err instanceof ApiError ? err.message : undefined);
      void loadDashboard();
    }
  };

  const isStale = useMemo(() => {
    const trip = data?.activeTrip;
    if (!trip || trip.status !== 'ACTIVE' || !trip.lastLocationAt) return false;
    return (Date.now() - new Date(trip.lastLocationAt).getTime()) / 1000 > (data?.gpsStaleSeconds ?? 25);
  }, [data]);

  const pendingRequests = useMemo(
    () => (data?.waitRequests ?? []).filter((w) => w.status === 'PENDING'),
    [data?.waitRequests],
  );

  if (loading) {
    return (
      <AppShell title="Driver Trip Console">
        <div className="space-y-4">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-[420px] w-full" />
        </div>
      </AppShell>
    );
  }

  if (!data?.assigned || !data.bus) {
    return (
      <AppShell title="Driver Trip Console">
        <EmptyState
          icon={<Bus className="h-6 w-6" />}
          title="No bus assigned yet"
          description="Ask the transport administrator to assign a bus and route to your driver account before starting a trip."
        />
      </AppShell>
    );
  }

  const trip = data.activeTrip;
  const route = data.route;

  return (
    <AppShell
      title={`${data.bus.busNumber} · ${data.bus.busName}`}
      subtitle={route ? `${route.name} (${directionLabel(route.direction)})` : 'No route assigned'}
      actions={
        <div className="flex items-center gap-2">
          {trip?.isSimulated && <Badge tone="amber">SIMULATED GPS MODE</Badge>}
          <Badge tone={trip?.status === 'ACTIVE' ? 'green' : trip?.status === 'PAUSED' ? 'amber' : 'slate'} dot>
            {trip ? trip.status : 'OFFLINE'}
          </Badge>
        </div>
      }
    >
      {/* Non-blocking pending Wait Requests Banner */}
      {pendingRequests.length > 0 && (
        <div className="mb-5 space-y-3">
          {pendingRequests.map((req) => (
            <div
              key={req.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border-2 border-[#0D3B2E] bg-[#E0F5EC] p-4 shadow-md sm:flex-row sm:items-center"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0D3B2E] text-white">
                  <Clock className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#0D3B2E]">
                    Student Arriving in 2 Minutes
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-[#0C211B]">
                    Boarding Point: {req.stopName}
                  </p>
                  <p className="text-xs text-[#475569]">
                    Student ETA: ~{Math.max(1, Math.round(req.studentWalkEtaSecs / 60))} min walk · Please hold briefly if safe
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button
                  size="sm"
                  icon={<CheckCircle2 className="h-4 w-4" />}
                  onClick={() => handleRespondWait(req.id, 'ACCEPT')}
                >
                  Acknowledge
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  icon={<XCircle className="h-4 w-4" />}
                  onClick={() => handleRespondWait(req.id, 'DECLINE')}
                >
                  Cannot Wait
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* GPS Warning Banner */}
      {(gpsError || (trip?.status === 'ACTIVE' && isStale && !trip.isSimulated)) && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-bold">GPS Signal Warning</p>
            <p className="mt-0.5 text-xs">
              {gpsError || 'Location updates have gone stale. Check that GPS is enabled and the tab stays open.'}
            </p>
          </div>
        </div>
      )}

      {/* Controls & KPI row */}
      <div className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <p className="text-xs font-bold uppercase tracking-wider text-[#64748B]">Trip Control</p>
          <div className="mt-3 flex flex-wrap gap-2.5">
            {!trip ? (
              <>
                <Button
                  size="lg"
                  className="flex-1"
                  loading={actionLoading}
                  icon={<Play className="h-4 w-4" />}
                  onClick={() => handleStartTrip(false)}
                  disabled={!route}
                >
                  Start Trip (Live GPS)
                </Button>
                {data.allowSimulationMode && (
                  <Button
                    size="lg"
                    variant="secondary"
                    loading={actionLoading}
                    icon={<FlaskConical className="h-4 w-4" />}
                    onClick={() => handleStartTrip(true)}
                    disabled={!route}
                  >
                    Simulate
                  </Button>
                )}
              </>
            ) : (
              <>
                {trip.status === 'ACTIVE' ? (
                  <Button
                    variant="secondary"
                    size="lg"
                    loading={actionLoading}
                    icon={<Pause className="h-4 w-4" />}
                    onClick={() => handleTripAction('pause')}
                  >
                    Pause Trip
                  </Button>
                ) : (
                  <Button
                    size="lg"
                    loading={actionLoading}
                    icon={<Play className="h-4 w-4" />}
                    onClick={() => handleTripAction('resume')}
                  >
                    Resume Trip
                  </Button>
                )}
                <Button
                  variant="danger"
                  size="lg"
                  loading={actionLoading}
                  icon={<Square className="h-4 w-4" />}
                  onClick={() => handleTripAction('end')}
                >
                  End Trip
                </Button>
                {data.allowSimulationMode && trip.status === 'ACTIVE' && (
                  <Button
                    variant="outline"
                    size="lg"
                    loading={actionLoading}
                    icon={<FlaskConical className="h-4 w-4" />}
                    onClick={handleToggleSim}
                  >
                    {trip.simulationRunning ? 'Stop Sim' : 'Start Sim'}
                  </Button>
                )}
              </>
            )}
          </div>
          {trip && trip.lastLat !== null && trip.lastLng !== null && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE6E1] bg-[#F4F7F5] px-3 py-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase text-[#64748B]">
                  Live Broadcast Location {trip.isSimulated ? '(SIM)' : '(GPS)'}
                </p>
                <p className="font-mono text-xs font-bold text-[#0D3B2E]">
                  {trip.lastLat.toFixed(5)}, {trip.lastLng.toFixed(5)}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Share2 className="h-3.5 w-3.5" />}
                  onClick={async () => {
                    const url = `https://www.google.com/maps?q=${trip.lastLat!.toFixed(6)},${trip.lastLng!.toFixed(6)}`;
                    try {
                      await navigator.clipboard.writeText(url);
                      notify('success', 'Live bus location link copied', url);
                    } catch {
                      notify('info', 'Coordinates', `${trip.lastLat!.toFixed(5)}, ${trip.lastLng!.toFixed(5)}`);
                    }
                  }}
                >
                  Copy Link
                </Button>
                <a
                  href={`https://www.google.com/maps?q=${trip.lastLat},${trip.lastLng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#D1DFD8] bg-white px-2.5 text-xs font-semibold text-[#0D3B2E] hover:bg-[#E0F5EC]"
                >
                  Maps <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          )}
          {data.allowSimulationMode && (
            <p className="mt-3 text-[11px] text-[#64748B]">
              Simulation mode is provided strictly for development testing and is clearly flagged as <strong className="text-amber-800">SIMULATED</strong> on every dashboard.
            </p>
          )}
        </Card>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:col-span-7">
          <Card className="p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#64748B]">
              <Radio className="h-3.5 w-3.5 text-[#0D3B2E]" /> GPS Status
            </div>
            <p className="mt-1.5 text-sm font-bold text-[#0C211B]">
              {trip?.isSimulated
                ? 'Simulated'
                : trackingLive
                  ? 'Sharing Live'
                  : gpsPermission === 'denied'
                    ? 'Denied'
                    : trip?.status === 'PAUSED'
                      ? 'Paused'
                      : 'Idle'}
            </p>
            <p className="mt-0.5 text-[10px] text-[#64748B]">
              {trip?.lastLocationAt ? formatRelativeTime(trip.lastLocationAt) : 'No fix yet'}
            </p>
          </Card>

          <Card className="p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#64748B]">
              <MapPin className="h-3.5 w-3.5 text-[#0D3B2E]" /> Next Stop
            </div>
            <p className="mt-1.5 truncate text-sm font-bold text-[#0C211B]">
              {trip?.nextStop?.stopName ?? route?.stops[0]?.stopName ?? '—'}
            </p>
            <p className="mt-0.5 text-[10px] text-[#64748B]">
              {trip?.nextStopEtaSeconds !== null && trip?.nextStopEtaSeconds !== undefined
                ? `ETA ~${formatSecondsShort(trip.nextStopEtaSeconds)}`
                : `${trip?.stopsRemaining ?? route?.stops.length ?? 0} stops left`}
            </p>
          </Card>

          <Card className="p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#64748B]">
              <Gauge className="h-3.5 w-3.5 text-[#0D3B2E]" /> Speed
            </div>
            <p className="mt-1.5 text-sm font-bold text-[#0C211B]">
              {formatSpeedKmh(trip?.lastSpeedMps)}
            </p>
            <p className="mt-0.5 text-[10px] text-[#64748B]">
              Accuracy: {trip?.lastAccuracyMeters ? `±${Math.round(trip.lastAccuracyMeters)}m` : '—'}
            </p>
          </Card>

          <Card className="p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#64748B]">
              <Navigation className="h-3.5 w-3.5 text-[#0D3B2E]" /> Remaining
            </div>
            <p className="mt-1.5 text-sm font-bold text-[#0C211B]">
              {trip?.stopsRemaining ?? route?.stops.length ?? 0} stops
            </p>
            <p className="mt-0.5 text-[10px] text-[#64748B]">
              {route?.stops.length ?? 0} total on route
            </p>
          </Card>
        </div>
      </div>

      {/* Live Map + Ordered Route Stops */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <TransitMap
            polylines={
              route
                ? [{ id: route.id, color: route.colorHex, points: route.polyline, weight: 5 }]
                : []
            }
            stops={
              route
                ? route.stops.map((s) => ({
                    id: s.id,
                    stopName: s.stopName,
                    sequenceOrder: s.sequenceOrder,
                    lat: s.latitude,
                    lng: s.longitude,
                    routeColor: route.colorHex,
                    isPassed: trip ? s.sequenceOrder <= trip.passedStopSequence : false,
                    isNext: trip?.nextStop?.sequenceOrder === s.sequenceOrder,
                  }))
                : []
            }
            buses={
              trip && trip.lastLat !== null && trip.lastLng !== null
                ? [
                    {
                      tripId: trip.id,
                      busId: data.bus.id,
                      busNumber: data.bus.busNumber,
                      busName: data.bus.busName,
                      routeId: route?.id ?? '',
                      lat: trip.lastLat,
                      lng: trip.lastLng,
                      speedMps: trip.lastSpeedMps,
                      heading: trip.lastHeading,
                      status: trip.status === 'PAUSED' ? 'PAUSED' : 'FIRST',
                      isSimulated: trip.isSimulated,
                      lastLocationAt: trip.lastLocationAt,
                      nextStopName: trip.nextStop?.stopName ?? null,
                    },
                  ]
                : []
            }
            heightClass="map-height-driver"
            showLegend={false}
          />
        </div>

        <Card className="lg:col-span-4">
          <h3 className="mb-3 text-sm font-bold text-[#0C211B]">Assigned Route Stops</h3>
          {route && route.stops.length > 0 ? (
            <ol className="space-y-2.5">
              {route.stops.map((s) => {
                const passed = trip ? s.sequenceOrder <= trip.passedStopSequence : false;
                const isNext = trip?.nextStop?.sequenceOrder === s.sequenceOrder;
                return (
                  <li
                    key={s.id}
                    className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${
                      isNext
                        ? 'border-[#0D3B2E] bg-[#E0F5EC]'
                        : passed
                          ? 'border-[#E5ECE8] bg-[#F8FBFA] opacity-65'
                          : 'border-[#E5ECE8] bg-white'
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                        isNext
                          ? 'bg-[#0D3B2E] text-white'
                          : passed
                            ? 'bg-slate-400 text-white'
                            : 'bg-[#E0F5EC] text-[#0D3B2E]'
                      }`}
                    >
                      {s.sequenceOrder}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-[#0C211B]">{s.stopName}</p>
                      <p className="truncate text-[10px] text-[#64748B]">
                        {s.landmark || `${s.latitude.toFixed(4)}, ${s.longitude.toFixed(4)}`}
                      </p>
                    </div>
                    {isNext && <Badge tone="blue">Next</Badge>}
                    {passed && <Badge tone="slate">Passed</Badge>}
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="text-xs text-[#64748B]">No stops configured for this route yet.</p>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
