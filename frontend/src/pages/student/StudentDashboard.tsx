import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MapPin,
  Search,
  LocateFixed,
  Bus,
  Clock,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Navigation,
  RefreshCw,
  ChevronRight,
  Route as RouteIcon,
  Timer,
  Undo2,
  ExternalLink,
  Share2,
  Crosshair,
  Footprints,
  BellRing,
} from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { TransitMap } from '../../components/map/MapProvider';
import type { MapMarkerBus, MapPolyline, MapStopMarker } from '../../components/map/types';
import { Card, EmptyState, Skeleton } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { apiRequest, ApiError } from '../../lib/api';
import { useSocket } from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import {
  directionLabel,
  formatDistance,
  formatEtaSourceLabel,
  formatRelativeTime,
  formatSecondsShort,
  formatSpeedKmh,
} from '../../lib/format';
import type {
  LiveBus,
  RouteStop,
  StopArrivalsResponse,
  TransitRoute,
  WaitEligibilityResponse,
  WaitRequestRecord,
} from '../../types';

export function StudentDashboard({ mode = 'STUDENT' }: { mode?: 'STUDENT' | 'TEACHER' }) {
  const { socket } = useSocket();
  const { notify } = useToast();

  const [routes, setRoutes] = useState<TransitRoute[]>([]);
  const [stops, setStops] = useState<RouteStop[]>([]);
  const [liveBuses, setLiveBuses] = useState<LiveBus[]>([]);
  const [selectedStopId, setSelectedStopId] = useState<string>('');
  const [arrivals, setArrivals] = useState<StopArrivalsResponse | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [routeSearchQuery, setRouteSearchQuery] = useState('');
  const [stopPickerOpen, setStopPickerOpen] = useState(false);

  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number; accuracyMeters?: number | null } | null>(null);
  const [locLoading, setLocLoading] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);

  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingArrivals, setLoadingArrivals] = useState(false);
  const [focusPoint, setFocusPoint] = useState<{ lat: number; lng: number; zoom?: number } | null>(null);
  const [followingTripId, setFollowingTripId] = useState<string | null>(null);

  // Wait request state (students only)
  const [eligibility, setEligibility] = useState<WaitEligibilityResponse | null>(null);
  const [activeWaitRequest, setActiveWaitRequest] = useState<WaitRequestRecord | null>(null);
  const [sendingWait, setSendingWait] = useState(false);
  const [countdown, setCountdown] = useState<number>(0);

  // Smart Catch-Up Plan state (student live location -> best reachable boarding point ONLY)
  interface CatchUpStopEval {
    id: string;
    stopName: string;
    landmark: string | null;
    sequenceOrder: number;
    latitude: number;
    longitude: number;
    busEtaSeconds: number;
    studentEtaSeconds: number;
    studentDistanceMeters: number;
    marginSeconds: number;
    catchStatus: 'CAN_CATCH' | 'TIGHT_CATCH' | 'TOO_LATE' | 'PASSED';
    canRequestArriveIn2Min: boolean;
  }
  interface CatchUpPlan {
    bus: {
      tripId: string;
      busId: string;
      busNumber: string;
      busName: string;
      isSimulated: boolean;
      hasPassedSelectedStop: boolean;
      passedStopName: string;
      nextStopName: string | null;
      nextStopEtaSeconds: number | null;
    } | null;
    notification: {
      type: 'MISSED_BUS' | 'APPROACHING' | 'NO_ACTIVE_BUS';
      title: string;
      message: string;
    };
    selectedStop: { id: string; stopName: string; sequenceOrder: number; latitude: number; longitude: number };
    recommendedStop: CatchUpStopEval | null;
    navigationPolyline: Array<[number, number]>;
    navigationSource: string;
    upcomingStops: CatchUpStopEval[];
  }
  const [catchUpPlan, setCatchUpPlan] = useState<CatchUpPlan | null>(null);
  const lastMissedNotifiedRef = useRef<string>('');

  const selectedStopIdRef = useRef(selectedStopId);
  selectedStopIdRef.current = selectedStopId;
  // Preserve student's personal missed-bus marks against public Socket.IO broadcasts
  const missedTripsByStopRef = useRef<Map<string, Set<string>>>(new Map());

  const applyLocalMissedFilter = useCallback((payload: StopArrivalsResponse): StopArrivalsResponse => {
    const missedSet = missedTripsByStopRef.current.get(payload.stop.id);
    if (!missedSet || missedSet.size === 0) return payload;
    const stillUpcoming = payload.upcoming
      .filter((b) => !missedSet.has(b.tripId))
      .map((b, idx) => ({ ...b, isFirstArriving: idx === 0 }));
    const movedToMissed = payload.upcoming
      .filter((b) => missedSet.has(b.tripId))
      .map((b) => ({
        ...b,
        status: 'MISSED' as const,
        isEligible: false,
        isFirstArriving: false,
        etaSeconds: null,
        etaLabel: 'Missed',
      }));
    const existingOther = payload.other.filter((o) => !movedToMissed.some((m) => m.tripId === o.tripId));
    return {
      ...payload,
      firstArriving: stillUpcoming[0] ?? null,
      upcoming: stillUpcoming,
      other: [...movedToMissed, ...existingOther],
    };
  }, []);

  // Load initial routes, stops, live buses
  const loadBaseData = useCallback(async (coords?: { lat: number; lng: number } | null) => {
    try {
      const qs = coords ? `?lat=${coords.lat}&lng=${coords.lng}` : '';
      const [routesRes, stopsRes, busesRes] = await Promise.all([
        apiRequest<{ routes: TransitRoute[] }>('/transit/routes'),
        apiRequest<{ stops: RouteStop[] }>(`/transit/stops${qs}`),
        apiRequest<{ buses: LiveBus[] }>('/transit/buses/live'),
      ]);
      setRoutes(routesRes.routes);
      setStops(stopsRes.stops);
      setLiveBuses(busesRes.buses);

      // Auto-select Sholinganallur on RT-OMR-TO when none selected yet so approaching buses show immediately
      if (!selectedStopIdRef.current && stopsRes.stops.length > 0) {
        const preferred =
          stopsRes.stops.find((s) => s.routeDirection === 'TO_COLLEGE' && s.stopName.toLowerCase().includes('sholinganallur')) ??
          stopsRes.stops.find((s) => s.routeDirection === 'TO_COLLEGE' && s.sequenceOrder >= 2) ??
          stopsRes.stops[0];
        setSelectedStopId(preferred.id);
      }
    } catch (err) {
      notify('error', 'Failed to load transit data', err instanceof ApiError ? err.message : undefined);
    } finally {
      setLoadingInitial(false);
    }
  }, [notify]);

  const fetchArrivals = useCallback(async (stopId: string, silent = false) => {
    if (!stopId) return;
    if (!silent) setLoadingArrivals(true);
    try {
      const res = await apiRequest<StopArrivalsResponse>(`/transit/stops/${stopId}/arrivals`);
      setArrivals(res);
      const missedSet = new Set(res.other.filter((o) => o.status === 'MISSED').map((o) => o.tripId));
      missedTripsByStopRef.current.set(stopId, missedSet);
    } catch {
      // silent refresh retry on next tick
    } finally {
      if (!silent) setLoadingArrivals(false);
    }
  }, []);

  const fetchWaitRequests = useCallback(async () => {
    if (mode !== 'STUDENT') return;
    try {
      const res = await apiRequest<{ waitRequests: WaitRequestRecord[] }>('/wait-requests/mine');
      const latest = res.waitRequests[0] ?? null;
      if (latest && (latest.status === 'PENDING' || Date.now() - new Date(latest.createdAt).getTime() < 5 * 60 * 1000)) {
        setActiveWaitRequest(latest);
      }
    } catch {
      // ignore
    }
  }, [mode]);

  const checkEligibility = useCallback(async (stopId: string, coords: { lat: number; lng: number }) => {
    if (mode !== 'STUDENT' || !stopId) return;
    try {
      const res = await apiRequest<WaitEligibilityResponse>('/wait-requests/eligibility', {
        method: 'POST',
        body: JSON.stringify({ stopId, lat: coords.lat, lng: coords.lng }),
      });
      setEligibility(res);
      if (res.activeRequest) {
        setActiveWaitRequest(res.activeRequest);
      }
    } catch {
      setEligibility(null);
    }
  }, [mode]);

  // One-shot geolocation detection (does NOT continuously track or persist student location)
  const detectMyLocation = useCallback((autoSelectNearest = true) => {
    if (!navigator.geolocation) {
      setLocError('Location is not supported by your browser. Please search and pick a stop manually.');
      return;
    }
    setLocLoading(true);
    setLocError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyMeters: pos.coords.accuracy ?? null,
        };
        setUserLocation(coords);
        setLocLoading(false);
        setFocusPoint({ lat: coords.lat, lng: coords.lng, zoom: 14 });
        try {
          const res = await apiRequest<{ stops: RouteStop[] }>(
            `/transit/stops?lat=${coords.lat}&lng=${coords.lng}`,
          );
          setStops(res.stops);
          if (autoSelectNearest && res.stops[0]) {
            setSelectedStopId(res.stops[0].id);
            notify('info', 'Nearest stop selected', `${res.stops[0].stopName} (${formatDistance(res.stops[0].distanceMeters)})`);
          }
        } catch {
          // ignore
        }
      },
      (err) => {
        setLocLoading(false);
        setLocError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. You can still search and select any bus stop manually.'
            : 'Unable to detect location right now. Please select a bus stop manually.',
        );
      },
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 60000 },
    );
  }, [notify]);

  useEffect(() => {
    void loadBaseData();
    void fetchWaitRequests();
    // Request student's approximate location once on initial open
    detectMyLocation(true);
  }, []);

  // Load arrivals & subscribe to Socket.IO stop room when stop changes
  useEffect(() => {
    if (!selectedStopId) return;
    void fetchArrivals(selectedStopId);
    if (socket) {
      socket.emit('subscribe:stop', selectedStopId);
    }
  }, [selectedStopId, socket, fetchArrivals]);

  // Periodically refresh arrivals and check wait eligibility
  useEffect(() => {
    if (!selectedStopId) return;
    const interval = setInterval(() => {
      void fetchArrivals(selectedStopId, true);
      if (mode === 'STUDENT' && userLocation) {
        void checkEligibility(selectedStopId, userLocation);
      }
    }, 10000);
    return () => clearInterval(interval);
  }, [selectedStopId, mode, userLocation, fetchArrivals, checkEligibility]);

  // Fetch personal catch-up plan whenever student location or selected stop changes
  const fetchCatchUpPlan = useCallback(
    async (stopId: string, coords: { lat: number; lng: number }, tripId?: string): Promise<CatchUpPlan | null> => {
      if (!stopId) return null;
      try {
        const plan = await apiRequest<CatchUpPlan>('/transit/catch-up-plan', {
          method: 'POST',
          body: JSON.stringify({ stopId, lat: coords.lat, lng: coords.lng, tripId }),
        });
        setCatchUpPlan(plan);
        if (plan.notification.type === 'MISSED_BUS' && plan.bus) {
          const key = `${plan.bus.tripId}:${plan.selectedStop.id}`;
          if (lastMissedNotifiedRef.current !== key) {
            lastMissedNotifiedRef.current = key;
            notify('info', plan.notification.title, plan.notification.message);
          }
        }
        return plan;
      } catch {
        return null;
      }
    },
    [notify],
  );

  // Check eligibility & catch-up plan whenever user location, selected stop, or active bus changes
  useEffect(() => {
    if (!selectedStopId || !userLocation) return;
    let active = true;
    void fetchCatchUpPlan(selectedStopId, userLocation).then((plan) => {
      if (!active || mode !== 'STUDENT') return;
      const targetStopForWait = plan?.recommendedStop?.id ?? selectedStopId;
      void checkEligibility(targetStopForWait, userLocation);
    });
    return () => {
      active = false;
    };
  }, [mode, selectedStopId, userLocation?.lat, userLocation?.lng, arrivals?.firstArriving?.tripId, arrivals?.firstArriving?.etaSeconds]);

  // Periodically refresh catch-up ETAs every 12s while user location is available
  useEffect(() => {
    if (!selectedStopId || !userLocation) return;
    const t = setInterval(() => {
      void fetchCatchUpPlan(selectedStopId, userLocation);
    }, 12000);
    return () => clearInterval(t);
  }, [selectedStopId, userLocation?.lat, userLocation?.lng, fetchCatchUpPlan]);

  // Real-time Socket.IO handlers
  useEffect(() => {
    if (!socket) return;

    const onBusLocation = (payload: LiveBus) => {
      setLiveBuses((prev) => {
        const idx = prev.findIndex((b) => b.tripId === payload.tripId);
        const updated: LiveBus = {
          ...payload,
          lastLocationAt: (payload as unknown as { recordedAt?: string }).recordedAt ?? payload.lastLocationAt ?? new Date().toISOString(),
          gpsAgeSeconds: 0,
          isGpsStale: false,
        };
        if (idx === -1) return [updated, ...prev];
        const copy = [...prev];
        copy[idx] = updated;
        return copy;
      });
      // Also update live coordinates inside the active arrival cards immediately
      setArrivals((prev) => {
        if (!prev) return prev;
        const recordedAt = (payload as unknown as { recordedAt?: string }).recordedAt ?? payload.lastLocationAt ?? new Date().toISOString();
        const patch = (b: typeof prev.firstArriving) =>
          b && b.tripId === payload.tripId
            ? {
                ...b,
                currentLat: payload.lat,
                currentLng: payload.lng,
                speedMps: payload.speedMps,
                heading: payload.heading,
                accuracyMeters: payload.accuracyMeters,
                lastLocationAt: recordedAt,
                gpsAgeSeconds: 0,
                nextStopName: payload.nextStopName ?? b.nextStopName,
              }
            : b;
        return {
          ...prev,
          firstArriving: patch(prev.firstArriving),
          upcoming: prev.upcoming.map((u) => patch(u) ?? u),
          other: prev.other.map((o) => patch(o) ?? o),
        };
      });
      // Follow live bus on map if user toggled Follow
      if (followingTripId && payload.tripId === followingTripId && payload.lat !== null && payload.lng !== null) {
        setFocusPoint({ lat: payload.lat, lng: payload.lng, zoom: 14 });
      }
    };

    const onTripStatus = (payload: { tripId: string; status: string }) => {
      if (payload.status === 'COMPLETED' || payload.status === 'CANCELLED') {
        setLiveBuses((prev) => prev.filter((b) => b.tripId !== payload.tripId));
      } else {
        void loadBaseData(userLocation);
      }
      if (selectedStopIdRef.current) {
        void fetchArrivals(selectedStopIdRef.current, true);
      }
    };

    const onArrivalsUpdated = (payload: StopArrivalsResponse) => {
      if (payload.stop?.id === selectedStopIdRef.current) {
        setArrivals(applyLocalMissedFilter(payload));
      }
    };

    const onWaitUpdate = (payload: WaitRequestRecord) => {
      setActiveWaitRequest(payload);
      if (payload.status === 'ACCEPTED') {
        notify('success', `Bus ${payload.busNumber} acknowledged`, 'Driver acknowledged your request. Please reach the stop safely.');
      } else if (payload.status === 'DECLINED') {
        notify('info', `Bus ${payload.busNumber} cannot wait`, 'Please check the next arriving bus.');
      } else if (payload.status === 'EXPIRED') {
        notify('info', 'Wait request expired', 'The 60-second request window ended without a response.');
      }
      if (selectedStopIdRef.current && userLocation) {
        void checkEligibility(selectedStopIdRef.current, userLocation);
      }
    };

    socket.on('bus:location', onBusLocation);
    socket.on('trip:status', onTripStatus);
    socket.on('arrivals:updated', onArrivalsUpdated);
    socket.on('wait:update', onWaitUpdate);

    return () => {
      socket.off('bus:location', onBusLocation);
      socket.off('trip:status', onTripStatus);
      socket.off('arrivals:updated', onArrivalsUpdated);
      socket.off('wait:update', onWaitUpdate);
    };
  }, [socket, loadBaseData, fetchArrivals, notify, userLocation, checkEligibility, followingTripId, applyLocalMissedFilter]);

  // Countdown timer for active PENDING wait request
  useEffect(() => {
    if (!activeWaitRequest || activeWaitRequest.status !== 'PENDING') {
      setCountdown(0);
      return;
    }
    const update = () => {
      const secs = Math.max(0, Math.ceil((new Date(activeWaitRequest.expiresAt).getTime() - Date.now()) / 1000));
      setCountdown(secs);
      if (secs === 0) {
        void fetchWaitRequests();
      }
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [activeWaitRequest, fetchWaitRequests]);

  const selectedStop = useMemo(
    () => stops.find((s) => s.id === selectedStopId) ?? null,
    [stops, selectedStopId],
  );

  const filteredStops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return stops;
    return stops.filter(
      (s) =>
        s.stopName.toLowerCase().includes(q) ||
        (s.routeName ?? '').toLowerCase().includes(q) ||
        (s.routeCode ?? '').toLowerCase().includes(q) ||
        (s.landmark ?? '').toLowerCase().includes(q),
    );
  }, [stops, searchQuery]);

  // Only show boarding point markers (no route polylines on the student/teacher map)
  const filteredRoutes = useMemo(() => {
    const q = routeSearchQuery.trim().toLowerCase();
    if (!q) return routes;
    return routes.filter(
      (r) =>
        r.routeCode.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.stops.some((s) => s.stopName.toLowerCase().includes(q)),
    );
  }, [routes, routeSearchQuery]);

  // Show ONLY the personal walking navigation route: Student live location -> Recommended boarding point
  const mapPolylines: MapPolyline[] = useMemo(() => {
    if (catchUpPlan?.navigationPolyline && catchUpPlan.navigationPolyline.length >= 2) {
      return [
        {
          id: 'student-to-stop-nav',
          color: catchUpPlan.recommendedStop?.catchStatus === 'CAN_CATCH' ? '#10B981' : '#7C3AED',
          points: catchUpPlan.navigationPolyline,
          weight: 5,
          opacity: 0.92,
          dashed: true,
        },
      ];
    }
    return [];
  }, [catchUpPlan]);

  const mapStops: MapStopMarker[] = useMemo(() => {
    const activeRoute = routes.find((r) => r.id === selectedStop?.routeId);
    const list = activeRoute ? activeRoute.stops : stops.slice(0, 20);
    return list.map((s) => ({
      id: s.id,
      stopName: s.stopName,
      sequenceOrder: s.sequenceOrder,
      lat: s.latitude,
      lng: s.longitude,
      routeId: s.routeId,
      routeCode: activeRoute?.routeCode ?? s.routeCode,
      routeColor: activeRoute?.colorHex ?? s.routeColor,
      landmark: s.landmark,
      isSelected: s.id === selectedStopId,
      isNext: Boolean(catchUpPlan?.recommendedStop && s.id === catchUpPlan.recommendedStop.id && s.id !== selectedStopId),
    }));
  }, [routes, stops, selectedStop, selectedStopId]);

  const mapBuses: MapMarkerBus[] = useMemo(() => {
    const statusByTrip = new Map<string, { status: MapMarkerBus['status']; etaLabel?: string }>();
    if (arrivals) {
      if (arrivals.firstArriving) {
        statusByTrip.set(arrivals.firstArriving.tripId, {
          status: 'FIRST',
          etaLabel: arrivals.firstArriving.etaLabel,
        });
      }
      for (const b of arrivals.upcoming) {
        if (!statusByTrip.has(b.tripId)) {
          statusByTrip.set(b.tripId, { status: 'APPROACHING', etaLabel: b.etaLabel });
        }
      }
      for (const b of arrivals.other) {
        const mappedStatus: MapMarkerBus['status'] =
          b.status === 'PASSED' || b.status === 'MISSED'
            ? 'PASSED'
            : b.status === 'WRONG_DIRECTION'
              ? 'WRONG_DIRECTION'
              : b.status === 'PAUSED'
                ? 'PAUSED'
                : 'STALE';
        statusByTrip.set(b.tripId, { status: mappedStatus, etaLabel: b.etaLabel });
      }
    }

    return liveBuses
      .filter((b) => b.lat !== null && b.lng !== null)
      .map((b) => {
        const evalInfo = statusByTrip.get(b.tripId);
        return {
          tripId: b.tripId,
          busId: b.busId,
          busNumber: b.busNumber,
          busName: b.busName,
          routeId: b.routeId,
          routeCode: b.routeCode,
          routeColor: b.routeColor,
          lat: b.lat!,
          lng: b.lng!,
          heading: b.heading,
          speedMps: b.speedMps,
          status: evalInfo?.status ?? (b.isGpsStale ? 'STALE' : b.routeId !== selectedStop?.routeId ? 'WRONG_DIRECTION' : 'OTHER'),
          etaLabel: evalInfo?.etaLabel,
          isSimulated: b.isSimulated,
          lastLocationAt: b.lastLocationAt,
          nextStopName: b.nextStopName,
        };
      });
  }, [liveBuses, arrivals, selectedStop]);

  const handleMarkMissed = async (tripId: string) => {
    if (!selectedStopId) return;
    try {
      const existing = missedTripsByStopRef.current.get(selectedStopId) ?? new Set<string>();
      existing.add(tripId);
      missedTripsByStopRef.current.set(selectedStopId, existing);
      const updated = await apiRequest<StopArrivalsResponse>(`/transit/stops/${selectedStopId}/missed`, {
        method: 'POST',
        body: JSON.stringify({ tripId }),
      });
      setArrivals(updated);
      if (userLocation) {
        void fetchCatchUpPlan(selectedStopId, userLocation, tripId);
      }
      notify('info', 'Marked as missed — finding best catch-up stop', updated.firstArriving ? `Next bus ${updated.firstArriving.busNumber} also available.` : 'Checking upcoming boarding points for you.');
    } catch (err) {
      notify('error', 'Action failed', err instanceof ApiError ? err.message : undefined);
    }
  };

  const handleUndoMissed = async (tripId: string) => {
    if (!selectedStopId) return;
    try {
      missedTripsByStopRef.current.get(selectedStopId)?.delete(tripId);
      const updated = await apiRequest<StopArrivalsResponse>(`/transit/stops/${selectedStopId}/missed/${tripId}`, {
        method: 'DELETE',
      });
      setArrivals(updated);
    } catch {
      // ignore
    }
  };

  const handleSendWaitRequest = async (overrideStopId?: string) => {
    const targetStopId = overrideStopId || catchUpPlan?.recommendedStop?.id || selectedStopId;
    if (!targetStopId || !userLocation) return;
    setSendingWait(true);
    try {
      const res = await apiRequest<{ waitRequest: WaitRequestRecord }>('/wait-requests', {
        method: 'POST',
        body: JSON.stringify({
          stopId: targetStopId,
          lat: userLocation.lat,
          lng: userLocation.lng,
        }),
      });
      setActiveWaitRequest(res.waitRequest);
      notify('success', `Sent to Bus ${res.waitRequest.busNumber}`, `Driver notified you will arrive at ${res.waitRequest.stopName} in ~2 mins.`);
      void checkEligibility(targetStopId, userLocation);
    } catch (err) {
      notify('error', 'Could not send notification', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSendingWait(false);
    }
  };

  const focusBus = (lat: number | null, lng: number | null) => {
    if (lat !== null && lng !== null) {
      setFocusPoint({ lat, lng, zoom: 15 });
    }
  };

  const shareBusLocation = async (busNumber: string, lat: number | null, lng: number | null, isSimulated?: boolean) => {
    if (lat === null || lng === null) {
      notify('info', 'Location unavailable', 'Waiting for GPS coordinates from this bus.');
      return;
    }
    const mapsUrl = `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
    const text = `Bus ${busNumber} live${isSimulated ? ' (SIMULATED)' : ''} location: ${mapsUrl}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `Bus ${busNumber} Live Location`, text, url: mapsUrl });
      } else {
        await navigator.clipboard.writeText(mapsUrl);
        notify('success', `Copied ${busNumber} location link`, mapsUrl);
      }
    } catch {
      try {
        await navigator.clipboard.writeText(mapsUrl);
        notify('success', `Copied ${busNumber} location link`, mapsUrl);
      } catch {
        notify('info', `Bus ${busNumber} coords`, `${lat.toFixed(5)}, ${lng.toFixed(5)}`);
      }
    }
  };

  const hasSimulatedBuses = liveBuses.some((b) => b.isSimulated);
  const firstBus = arrivals?.firstArriving ?? null;
  const nextBuses = arrivals?.upcoming.slice(1) ?? [];
  const otherBuses = arrivals?.other ?? [];

  return (
    <AppShell
      title={mode === 'TEACHER' ? 'Faculty Live Bus Tracker' : 'Available College Buses'}
      subtitle={selectedStop ? `Real-time verified locations arriving at ${selectedStop.stopName} · ${selectedStop.routeName}` : 'Select your bus stop to view prioritized live arrivals'}
      centerPillText={selectedStop ? `${selectedStop.stopName}` : "St. Joseph's College"}
      onLocationClick={() => detectMyLocation(true)}
      actions={
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            loading={locLoading}
            icon={<LocateFixed className="h-3.5 w-3.5" />}
            onClick={() => detectMyLocation(true)}
          >
            <span className="hidden sm:inline">Nearest Stop</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon={<RefreshCw className={`h-3.5 w-3.5 ${loadingArrivals ? 'animate-spin' : ''}`} />}
            onClick={() => {
              void loadBaseData(userLocation);
              if (selectedStopId) void fetchArrivals(selectedStopId);
            }}
          >
            <span className="hidden sm:inline">Refresh</span>
          </Button>
        </div>
      }
    >
      {/* Simulated GPS transparency banner */}
      {hasSimulatedBuses && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              <strong>Live Demo Simulation Active:</strong> Buses marked <strong>SIM</strong> are moving along real road corridors using simulated GPS for preview. Real driver device GPS overrides simulation automatically.
            </span>
          </div>
          <Badge tone="amber">SIMULATED</Badge>
        </div>
      )}

      {/* Stop selector bar */}
      <Card padded={false} className="mb-5 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F3EEFF] text-[#7C3AED]">
              <MapPin className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                Selected Bus Stop
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-sm font-bold text-[#1E1B4B]">
                  {selectedStop ? selectedStop.stopName : 'Choose a stop'}
                </p>
                {selectedStop && (
                  <Badge tone="blue">{directionLabel(selectedStop.routeDirection)}</Badge>
                )}
                {selectedStop?.distanceMeters !== null && selectedStop?.distanceMeters !== undefined && (
                  <span className="text-xs font-medium text-[#64748B]">
                    {formatDistance(selectedStop.distanceMeters)} away
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            onClick={() => setStopPickerOpen((v) => !v)}
            className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#ECE8F6] bg-[#FAFAFE] px-4 py-2 text-xs font-semibold text-[#4C1D95] transition-colors hover:border-[#7C3AED] hover:bg-[#F3EEFF]"
          >
            <Search className="h-3.5 w-3.5" />
            {stopPickerOpen ? 'Hide stop picker' : 'Change / Search stop'}
          </button>
        </div>

        {locError && (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {locError}
          </p>
        )}

        {/* Popular stops pill row (myspot style — scrollable on tiny phones) */}
        <div className="no-scrollbar mt-3 flex items-center gap-2 overflow-x-auto border-t border-[#F0ECF8] pt-3 sm:flex-wrap sm:overflow-visible">
          <span className="shrink-0 text-[10px] font-extrabold uppercase tracking-wider text-[#94A3B8]">
            Popular:
          </span>
          {stops
            .filter(
              (s, idx, arr) =>
                arr.findIndex((x) => x.stopName === s.stopName) === idx &&
                ['OMR Bus Stand', 'Thoraipakkam', 'Sholinganallur', 'Semmancheri', 'Tambaram', 'Velacherry Railway Station', 'Guindy Balaji Hospital', 'Porur'].some((k) =>
                  s.stopName.toLowerCase().includes(k.toLowerCase()),
                ),
            )
            .slice(0, 6)
            .map((s) => {
            const active = s.id === selectedStopId;
            return (
              <button
                key={s.id}
                onClick={() => {
                  setSelectedStopId(s.id);
                  setFocusPoint({ lat: s.latitude, lng: s.longitude, zoom: 14 });
                }}
                className={`shrink-0 cursor-pointer whitespace-nowrap rounded-full border px-3 py-1 text-[11px] font-semibold transition-all ${
                  active
                    ? 'border-[#7C3AED] bg-[#7C3AED] text-white shadow-sm shadow-[#7C3AED]/25'
                    : 'border-[#E6E1F5] bg-white text-[#475569] hover:border-[#C4B5FD] hover:bg-[#F3EEFF] hover:text-[#4C1D95]'
                }`}
              >
                {s.stopName.length > 18 ? s.stopName.slice(0, 18) + '…' : s.stopName}
              </button>
            );
          })}
        </div>

        {stopPickerOpen && (
          <div className="mt-4 border-t border-[#F0ECF8] pt-4">
            <div className="relative mb-3">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by stop name, landmark, or route (e.g. OMR, Tambaram, Navalur)…"
                className="w-full rounded-xl border border-[#E4DDF4] bg-white py-2 pl-9 pr-3 text-sm text-[#1E1B4B] placeholder:text-[#94A3B8] focus:border-[#7C3AED] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/15"
              />
            </div>
            <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
              {filteredStops.map((s) => {
                const isSelected = s.id === selectedStopId;
                return (
                  <button
                    key={s.id}
                    onClick={() => {
                      setSelectedStopId(s.id);
                      setStopPickerOpen(false);
                      setFocusPoint({ lat: s.latitude, lng: s.longitude, zoom: 14 });
                    }}
                    className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 text-left transition-all ${
                      isSelected
                        ? 'border-[#7C3AED] bg-[#F3EEFF]'
                        : 'border-[#F0ECF8] bg-white hover:border-[#C4B5FD] hover:bg-[#FCFBFF]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[#1E1B4B]">{s.stopName}</p>
                      <p className="truncate text-[11px] text-[#64748B]">
                        {s.routeCode} · {directionLabel(s.routeDirection)}
                      </p>
                    </div>
                    {s.distanceMeters !== null && s.distanceMeters !== undefined ? (
                      <span className="ml-2 shrink-0 text-[11px] font-semibold text-[#7C3AED]">
                        {formatDistance(s.distanceMeters)}
                      </span>
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-[#94A3B8]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </Card>

      {/* Main layout: fluid Map + Arrivals Panel across all aspect ratios */}
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
        {/* Map Column */}
        <div className="min-w-0 space-y-4 lg:col-span-7 xl:col-span-8 2xl:col-span-9">
          <TransitMap
            polylines={mapPolylines}
            stops={mapStops}
            buses={mapBuses}
            userLocation={userLocation}
            focusPoint={focusPoint}
            onStopClick={(s) => setSelectedStopId(s.id)}
            heightClass="map-height-hero"
          />

          {/* Missed-Bus Notification & Shortest Arrival Route Container (directly after the map) */}
          {catchUpPlan && (catchUpPlan.notification.type === 'MISSED_BUS' || catchUpPlan.recommendedStop) && (
            <div
              className={`overflow-hidden rounded-2xl border p-4 shadow-sm ${
                catchUpPlan.notification.type === 'MISSED_BUS'
                  ? 'border-amber-300 bg-amber-50/90'
                  : 'border-[#DDD6FE] bg-white'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {catchUpPlan.notification.type === 'MISSED_BUS' ? (
                  <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                ) : (
                  <Footprints className="mt-0.5 h-5 w-5 shrink-0 text-[#7C3AED]" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-[#1E1B4B]">
                      {catchUpPlan.notification.type === 'MISSED_BUS'
                        ? 'Missed Bus · Shortest Catch Route'
                        : 'Shortest Arrival Route'}
                    </p>
                    {catchUpPlan.recommendedStop && (
                      <Badge
                        tone={
                          catchUpPlan.recommendedStop.catchStatus === 'CAN_CATCH'
                            ? 'green'
                            : catchUpPlan.recommendedStop.catchStatus === 'TIGHT_CATCH'
                              ? 'amber'
                              : 'red'
                        }
                      >
                        {catchUpPlan.recommendedStop.catchStatus === 'CAN_CATCH'
                          ? 'Catchable'
                          : catchUpPlan.recommendedStop.catchStatus === 'TIGHT_CATCH'
                            ? 'Tight Catch'
                            : 'Too Late'}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 text-xs font-bold text-[#1E1B4B]">
                    {catchUpPlan.notification.title}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-[#475569]">
                    {catchUpPlan.notification.message}
                  </p>
                </div>
              </div>

              {catchUpPlan.recommendedStop && (
                <div className="mt-3 rounded-xl border border-[#ECE8F6] bg-white p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#1E1B4B]">
                      Best Stop: {catchUpPlan.recommendedStop.stopName}
                    </span>
                    <span className="text-[11px] font-semibold text-[#7C3AED]">
                      {formatDistance(catchUpPlan.recommendedStop.studentDistanceMeters)} walk
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[11px]">
                    <div className="rounded-lg bg-[#FAFAFE] p-2">
                      <p className="text-[9px] font-bold uppercase text-[#64748B]">Your Walk</p>
                      <p className="font-bold text-[#1E1B4B]">
                        {formatSecondsShort(catchUpPlan.recommendedStop.studentEtaSeconds)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-[#FAFAFE] p-2">
                      <p className="text-[9px] font-bold uppercase text-[#64748B]">Bus ETA</p>
                      <p className="font-bold text-[#7C3AED]">
                        {catchUpPlan.bus ? formatSecondsShort(catchUpPlan.recommendedStop.busEtaSeconds) : '—'}
                      </p>
                    </div>
                    <div className="rounded-lg bg-[#FAFAFE] p-2">
                      <p className="text-[9px] font-bold uppercase text-[#64748B]">Margin</p>
                      <p
                        className={`font-bold ${
                          catchUpPlan.recommendedStop.marginSeconds >= 30
                            ? 'text-emerald-700'
                            : catchUpPlan.recommendedStop.marginSeconds >= -90
                              ? 'text-amber-700'
                              : 'text-rose-700'
                        }`}
                      >
                        {catchUpPlan.bus
                          ? `${catchUpPlan.recommendedStop.marginSeconds >= 0 ? '+' : ''}${Math.round(catchUpPlan.recommendedStop.marginSeconds / 60)}m`
                          : '—'}
                      </p>
                    </div>
                  </div>

                  {/* ARRIVE IN 2 MINS button for the recommended boarding point */}
                  {mode === 'STUDENT' && catchUpPlan.bus && catchUpPlan.recommendedStop.canRequestArriveIn2Min && (!activeWaitRequest || activeWaitRequest.status !== 'PENDING') && (
                    <Button
                      className="mt-3 w-full"
                      size="lg"
                      loading={sendingWait}
                      icon={<Clock className="h-4 w-4" />}
                      onClick={() => void handleSendWaitRequest(catchUpPlan.recommendedStop!.id)}
                    >
                      Arrive in 2 Mins · Notify {catchUpPlan.bus.busNumber}
                    </Button>
                  )}

                  {userLocation && (
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&origin=${userLocation.lat},${userLocation.lng}&destination=${catchUpPlan.recommendedStop.latitude},${catchUpPlan.recommendedStop.longitude}&travelmode=walking`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#DDD6FE] bg-[#F3EEFF] px-3 py-2 text-xs font-bold text-[#4C1D95] transition-colors hover:bg-[#EDE9FE]"
                    >
                      Open Walking Directions in Google Maps <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              )}

              {/* Comparison table across ALL remaining upcoming stops */}
              {catchUpPlan.upcomingStops.length > 1 && (
                <div className="mt-3 space-y-1.5">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#64748B]">
                    Upcoming Stops: Bus ETA vs Your Walk ETA
                  </p>
                  <div className="grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-2">
                    {catchUpPlan.upcomingStops.map((st) => {
                      const isRec = catchUpPlan.recommendedStop?.id === st.id;
                      return (
                        <div
                          key={st.id}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                            isRec
                              ? 'border-emerald-300 bg-emerald-50'
                              : 'border-[#F0ECF8] bg-white'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate font-bold text-[#1E1B4B]">
                              {st.sequenceOrder}. {st.stopName}
                            </p>
                            <p className="text-[10px] text-[#64748B]">
                              Bus: {formatSecondsShort(st.busEtaSeconds)} · You: {formatSecondsShort(st.studentEtaSeconds)}
                            </p>
                          </div>
                          <Badge
                            tone={
                              st.catchStatus === 'CAN_CATCH'
                                ? 'green'
                                : st.catchStatus === 'TIGHT_CATCH'
                                  ? 'amber'
                                  : 'red'
                            }
                          >
                            {st.catchStatus === 'CAN_CATCH'
                              ? 'Catch'
                              : st.catchStatus === 'TIGHT_CATCH'
                                ? 'Tight'
                                : 'Too Late'}
                          </Badge>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Selected Route Boarding Points & Morning Timings */}
          {selectedStop && (() => {
            const activeRoute = routes.find((r) => r.id === selectedStop.routeId);
            if (!activeRoute || activeRoute.stops.length === 0) return null;
            return (
              <Card>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-[#1E1B4B]">
                      {activeRoute.name}
                    </h2>
                    <p className="text-[11px] text-[#64748B]">
                      {activeRoute.routeCode} · {activeRoute.stops.length} boarding stops → St. Joseph's College of Engineering
                    </p>
                  </div>
                  <Badge tone={activeRoute.direction === 'TO_COLLEGE' ? 'blue' : 'slate'}>
                    {directionLabel(activeRoute.direction)}
                  </Badge>
                </div>
                <div className="flex flex-wrap gap-2">
                  {activeRoute.stops.map((st) => {
                    const isSel = st.id === selectedStopId;
                    const isCollege = st.stopName.toLowerCase().includes("st. joseph");
                    return (
                      <button
                        key={st.id}
                        onClick={() => {
                          setSelectedStopId(st.id);
                          setFocusPoint({ lat: st.latitude, lng: st.longitude, zoom: 14 });
                        }}
                        className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-all ${
                          isSel
                            ? 'border-[#7C3AED] bg-[#7C3AED] text-white shadow-sm'
                            : isCollege
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                              : 'border-[#ECE8F6] bg-[#FCFBFF] text-[#1E1B4B] hover:border-[#C4B5FD] hover:bg-[#F3EEFF]'
                        }`}
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                            isSel
                              ? 'bg-white text-[#7C3AED]'
                              : isCollege
                                ? 'bg-emerald-600 text-white'
                                : 'bg-[#F3EEFF] text-[#7C3AED]'
                          }`}
                        >
                          {st.sequenceOrder}
                        </span>
                        <div className="min-w-0">
                          <p className="font-bold leading-tight">{st.stopName}</p>
                          {st.landmark && (
                            <p className={`text-[10px] ${isSel ? 'text-violet-100' : 'text-[#64748B]'}`}>
                              {st.landmark.split('·')[0].trim()}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </Card>
            );
          })()}

          {/* Searchable Route Directory (All St. Joseph's Routes) */}
          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <RouteIcon className="h-4 w-4 text-[#7C3AED]" />
                <h2 className="text-sm font-bold text-[#1E1B4B]">All College Bus Routes</h2>
                <Badge tone="blue">{filteredRoutes.length} Found</Badge>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-2 h-3.5 w-3.5 text-[#7C3AED]" />
                <input
                  type="text"
                  value={routeSearchQuery}
                  onChange={(e) => setRouteSearchQuery(e.target.value)}
                  placeholder="Search route no., area, or stop…"
                  className="w-full rounded-full border border-[#E4DDF4] bg-[#FCFBFF] py-1.5 pl-8 pr-3 text-xs text-[#1E1B4B] placeholder:text-[#94A3B8] focus:border-[#7C3AED] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/15"
                />
              </div>
            </div>
            <div className="grid max-h-[340px] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-3">
              {filteredRoutes.map((r) => (
                <button
                  key={r.id}
                  onClick={() => {
                    if (r.stops[0]) {
                      setSelectedStopId(r.stops[0].id);
                      setFocusPoint({ lat: r.stops[0].latitude, lng: r.stops[0].longitude, zoom: 12 });
                    }
                  }}
                  className={`cursor-pointer rounded-xl border p-3 text-left transition-all ${
                    selectedStop?.routeId === r.id
                      ? 'border-[#7C3AED] bg-[#F3EEFF]/70 ring-1 ring-[#DDD6FE]'
                      : 'border-[#F0ECF8] bg-[#FCFBFF] hover:border-[#C4B5FD] hover:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#4C1D95]">{r.routeCode}</span>
                    <Badge tone={r.direction === 'TO_COLLEGE' ? 'blue' : 'slate'}>
                      {directionLabel(r.direction)}
                    </Badge>
                  </div>
                  <p className="mt-1 truncate text-xs font-bold text-[#1E1B4B]">{r.name}</p>
                  <p className="mt-0.5 truncate text-[11px] text-[#64748B]">
                    {r.stops.length} stops · {r.stops[0]?.landmark?.split('·')[0]?.trim() || '7:15 AM arrival'}
                  </p>
                </button>
              ))}
            </div>
          </Card>
        </div>

        {/* Arrivals & Wait Request Column */}
        <div className="min-w-0 space-y-4 lg:col-span-5 xl:col-span-4 2xl:col-span-3">
          {loadingInitial ? (
            <div className="space-y-3">
              <Skeleton className="h-44 w-full" />
              <Skeleton className="h-28 w-full" />
            </div>
          ) : (
            <>
              {/* Wait Request Status Banner (if active/recent) */}
              {mode === 'STUDENT' && activeWaitRequest && (
                <div
                  className={`rounded-2xl border p-4 shadow-sm ${
                    activeWaitRequest.status === 'PENDING'
                      ? 'border-[#7C3AED]/40 bg-[#F3EEFF]'
                      : activeWaitRequest.status === 'ACCEPTED'
                        ? 'border-emerald-200 bg-emerald-50'
                        : activeWaitRequest.status === 'DECLINED'
                          ? 'border-amber-200 bg-amber-50'
                          : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      {activeWaitRequest.status === 'PENDING' && (
                        <Timer className="mt-0.5 h-5 w-5 shrink-0 text-[#7C3AED]" />
                      )}
                      {activeWaitRequest.status === 'ACCEPTED' && (
                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                      )}
                      {activeWaitRequest.status === 'DECLINED' && (
                        <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                      )}
                      {activeWaitRequest.status === 'EXPIRED' && (
                        <Clock className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
                      )}
                      <div>
                        <p className="text-xs font-bold text-[#1E1B4B]">
                          {activeWaitRequest.status === 'PENDING'
                            ? `Wait request sent to ${activeWaitRequest.busNumber}`
                            : activeWaitRequest.status === 'ACCEPTED'
                              ? 'Driver acknowledged your request'
                              : activeWaitRequest.status === 'DECLINED'
                                ? 'Driver cannot wait'
                                : 'Wait request expired'}
                        </p>
                        <p className="mt-0.5 text-xs text-[#475569]">
                          {activeWaitRequest.status === 'PENDING'
                            ? `Stop: ${activeWaitRequest.stopName} · waiting for driver confirmation…`
                            : activeWaitRequest.status === 'ACCEPTED'
                              ? 'Please reach the stop safely.'
                              : activeWaitRequest.status === 'DECLINED'
                                ? 'Please check the next arriving bus below.'
                                : 'No response within 60 seconds.'}
                        </p>
                      </div>
                    </div>
                    {activeWaitRequest.status === 'PENDING' && (
                      <Badge tone="navy" className="font-mono">{countdown}s</Badge>
                    )}
                  </div>
                </div>
              )}

              {/* FIRST ARRIVING BUS Card */}
              {firstBus ? (
                <div className="overflow-hidden rounded-2xl border-2 border-[#7C3AED] bg-white shadow-[0_12px_30px_-12px_rgba(124,58,237,0.28)]">
                  <div className="flex items-center justify-between bg-[#7C3AED] px-4 py-2 text-white">
                    <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider">
                      <Bus className="h-3.5 w-3.5" />
                      First Arriving Bus
                    </span>
                    <div className="flex items-center gap-1.5">
                      {firstBus.isSimulated && (
                        <span className="rounded-full bg-amber-300 px-2 py-0.5 text-[9px] font-extrabold uppercase text-amber-950">
                          Simulated GPS
                        </span>
                      )}
                      <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold">
                        {firstBus.etaSource === 'GOOGLE_ROUTES_TRAFFIC' ? 'Live Traffic' : 'Road ETA'}
                      </span>
                    </div>
                  </div>

                  <div className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-lg font-extrabold tracking-tight text-[#1E1B4B]">
                          {firstBus.busNumber}{' '}
                          <span className="text-sm font-semibold text-[#64748B]">· {firstBus.busName}</span>
                        </p>
                        <p className="mt-0.5 text-xs text-[#64748B]">{firstBus.routeName}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-xl font-extrabold text-[#7C3AED]">
                          {formatSecondsShort(firstBus.etaSeconds)}
                        </p>
                        <p className="text-[11px] font-medium text-[#64748B]">
                          {formatDistance(firstBus.distanceRemainingMeters)} left
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-xl bg-[#FAFAFE] p-3 text-xs">
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-[#64748B]">Next Stop</p>
                        <p className="mt-0.5 truncate font-semibold text-[#1E1B4B]">
                          {firstBus.nextStopName ?? '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-[#64748B]">Speed / Updated</p>
                        <p className="mt-0.5 font-semibold text-[#1E1B4B]">
                          {formatSpeedKmh(firstBus.speedMps)} · {formatRelativeTime(firstBus.lastLocationAt)}
                        </p>
                      </div>
                      {firstBus.currentLat !== null && firstBus.currentLng !== null && (
                        <div className="col-span-2 flex items-center justify-between border-t border-[#ECE8F6] pt-2">
                          <div>
                            <p className="text-[10px] font-semibold uppercase text-[#64748B]">Live Bus Coordinates</p>
                            <p className="font-mono text-[11px] font-semibold text-[#4C1D95]">
                              {firstBus.currentLat.toFixed(5)}, {firstBus.currentLng.toFixed(5)}
                            </p>
                          </div>
                          <a
                            href={`https://www.google.com/maps?q=${firstBus.currentLat},${firstBus.currentLng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-[#7C3AED] shadow-xs ring-1 ring-[#ECE8F6] hover:bg-[#F3EEFF]"
                          >
                            Google Maps <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      )}
                    </div>

                    <p className="mt-2.5 text-[11px] text-[#64748B]">
                      Estimate only ({formatEtaSourceLabel(firstBus.etaSource)}). Arrival may vary with traffic.
                    </p>

                    {/* Special 1-Min Wait Request Button (shown only when conditions met) */}
                    {mode === 'STUDENT' && eligibility?.eligible && eligibility.targetBus?.tripId === firstBus.tripId && (
                      <div className="mt-3 rounded-xl border border-[#DDD6FE] bg-[#F3EEFF] p-3">
                        <div className="mb-2 flex items-center justify-between text-[11px] text-[#4C1D95]">
                          <span className="font-semibold">
                            Your walk: ~{Math.max(1, Math.round((eligibility.studentWalkEtaSeconds ?? 120) / 60))} min
                          </span>
                          <span className="font-semibold">
                            Bus ETA: {firstBus.etaLabel}
                          </span>
                        </div>
                        <Button
                          className="w-full"
                          size="lg"
                          loading={sendingWait}
                          icon={<Clock className="h-4 w-4" />}
                          onClick={() => void handleSendWaitRequest(firstBus.targetStopId)}
                        >
                          Arrive in 2 Mins · Request Wait
                        </Button>
                        <p className="mt-1.5 text-center text-[10px] text-[#475569]">
                          Sent only to {firstBus.busNumber}. Driver decides whether it is safe to wait.
                        </p>
                      </div>
                    )}

                    {/* Helpful reason when student has location enabled but wait button isn't active */}
                    {mode === 'STUDENT' && userLocation && eligibility && !eligibility.eligible && !activeWaitRequest && eligibility.reason && (
                      <p className="mt-3 rounded-xl border border-[#F0ECF8] bg-[#FCFBFF] px-3 py-2 text-[11px] text-[#64748B]">
                        Wait request unavailable: {eligibility.reason}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        variant={followingTripId === firstBus.tripId ? 'primary' : 'secondary'}
                        size="sm"
                        className="flex-1"
                        icon={<Crosshair className="h-3.5 w-3.5" />}
                        onClick={() => {
                          if (followingTripId === firstBus.tripId) {
                            setFollowingTripId(null);
                          } else {
                            setFollowingTripId(firstBus.tripId);
                            focusBus(firstBus.currentLat, firstBus.currentLng);
                          }
                        }}
                      >
                        {followingTripId === firstBus.tripId ? 'Following' : 'Follow live'}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        icon={<Share2 className="h-3.5 w-3.5" />}
                        onClick={() => void shareBusLocation(firstBus.busNumber, firstBus.currentLat, firstBus.currentLng, firstBus.isSimulated)}
                      >
                        Share
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleMarkMissed(firstBus.tripId)}
                      >
                        Missed
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <EmptyState
                  icon={<Bus className="h-5 w-5" />}
                  title="No approaching buses right now"
                  description={
                    selectedStop
                      ? `There are currently no active buses heading toward ${selectedStop.stopName} with live GPS data.`
                      : 'Select a bus stop above to see prioritized arrival estimates.'
                  }
                />
              )}

              {/* NEXT ARRIVING BUSES */}
              {nextBuses.length > 0 && (
                <Card padded={false} className="overflow-hidden">
                  <div className="border-b border-[#F0ECF8] bg-[#FCFBFF] px-4 py-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#4C1D95]">
                      Next Arriving Buses ({nextBuses.length})
                    </h3>
                  </div>
                  <div className="divide-y divide-[#F4F0FA]">
                    {nextBuses.map((bus) => (
                      <div key={bus.tripId} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-[#1E1B4B]">{bus.busNumber}</span>
                            <span className="truncate text-xs text-[#64748B]">{bus.busName}</span>
                            {bus.isSimulated && <Badge tone="amber">SIM</Badge>}
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#64748B]">
                            {formatDistance(bus.distanceRemainingMeters)} · Next: {bus.nextStopName ?? '—'} ·{' '}
                            {formatRelativeTime(bus.lastLocationAt)}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <span className="text-sm font-bold text-[#4C1D95]">
                            {formatSecondsShort(bus.etaSeconds)}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => focusBus(bus.currentLat, bus.currentLng)}
                              className="cursor-pointer text-[11px] font-semibold text-[#7C3AED] hover:underline"
                            >
                              Locate
                            </button>
                            {bus.currentLat !== null && bus.currentLng !== null && (
                              <button
                                onClick={() => void shareBusLocation(bus.busNumber, bus.currentLat, bus.currentLng, bus.isSimulated)}
                                className="cursor-pointer text-[11px] font-semibold text-[#64748B] hover:text-[#7C3AED]"
                                title="Share live bus location"
                              >
                                <Share2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              {/* PASSED / MISSED / STALE / OPPOSITE DIRECTION */}
              {otherBuses.length > 0 && (
                <Card padded={false} className="overflow-hidden">
                  <div className="border-b border-[#F0ECF8] px-4 py-2.5">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                      Excluded / Unavailable Buses ({otherBuses.length})
                    </h3>
                  </div>
                  <div className="divide-y divide-[#F1F5F9]">
                    {otherBuses.map((bus) => (
                      <div key={`${bus.tripId}-${bus.status}`} className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-[#475569]">{bus.busNumber}</span>
                            <span className="truncate text-[#64748B]">{bus.busName}</span>
                          </div>
                          <p className="text-[10px] text-[#64748B]">
                            {bus.status === 'WRONG_DIRECTION'
                              ? 'Opposite direction / different route'
                              : bus.status === 'GPS_STALE'
                                ? `GPS stale (${bus.gpsAgeSeconds ?? '?'}s old)`
                                : bus.status === 'GPS_UNAVAILABLE'
                                  ? 'Waiting for driver GPS signal'
                                  : bus.status === 'PASSED'
                                    ? 'Already passed your selected stop'
                                    : bus.status === 'MISSED'
                                      ? 'Marked as missed by you'
                                      : 'Trip paused by driver'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Badge
                            tone={
                              bus.status === 'PASSED' || bus.status === 'MISSED'
                                ? 'slate'
                                : 'amber'
                            }
                          >
                            {bus.status === 'GPS_STALE'
                              ? 'Stale'
                              : bus.status === 'GPS_UNAVAILABLE'
                                ? 'No GPS'
                                : bus.status === 'WRONG_DIRECTION'
                                  ? 'Opposite'
                                  : bus.status === 'PASSED'
                                    ? 'Passed'
                                    : bus.status === 'MISSED'
                                      ? 'Missed'
                                      : 'Paused'}
                          </Badge>
                          {bus.status === 'MISSED' && (
                            <button
                              onClick={() => handleUndoMissed(bus.tripId)}
                              className="cursor-pointer rounded p-1 text-[#7C3AED] hover:bg-[#F3EEFF]"
                              title="Undo missed"
                            >
                              <Undo2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              {/* Privacy Note */}
              {mode === 'STUDENT' && (
                <div className="flex items-start gap-2 rounded-xl border border-[#ECE8F6] bg-[#FCFBFF] p-3 text-[11px] text-[#64748B]">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7C3AED]" />
                  <span>
                    Your location is used only in your browser to suggest the nearest stop and verify wait-request walking time. It is never continuously tracked or stored.
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}
