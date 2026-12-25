import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Plus,
  Search,
  Save,
  ArrowUp,
  ArrowDown,
  Trash2,
  MapPin,
  Route as RouteIcon,
} from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { TransitMap } from '../../components/map/MapProvider';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { apiRequest, ApiError } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { directionLabel } from '../../lib/format';
import type { TransitRoute } from '../../types';

interface EditableStop {
  id?: string;
  stopName: string;
  landmark: string;
  latitude: number;
  longitude: number;
  expectedOffsetMins: string;
}

interface GeocodeHit {
  name: string;
  displayName: string;
  lat: number;
  lng: number;
}

export function RouteManagementPage() {
  const { notify } = useToast();
  const [routes, setRoutes] = useState<TransitRoute[]>([]);
  const [buses, setBuses] = useState<Array<{ id: string; busNumber: string; busName: string }>>([]);
  const [selectedRouteId, setSelectedRouteId] = useState('');
  const [draftStops, setDraftStops] = useState<EditableStop[]>([]);
  const [savingStops, setSavingStops] = useState(false);

  const [geoQuery, setGeoQuery] = useState('');
  const [geoResults, setGeoResults] = useState<GeocodeHit[]>([]);
  const [searchingGeo, setSearchingGeo] = useState(false);
  const [focusPoint, setFocusPoint] = useState<{ lat: number; lng: number; zoom?: number } | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newRoute, setNewRoute] = useState({
    routeCode: '',
    name: '',
    description: '',
    direction: 'TO_COLLEGE',
    colorHex: '#0D3B2E',
    busId: '',
  });

  const load = useCallback(async () => {
    try {
      const [rRes, bRes] = await Promise.all([
        apiRequest<{ routes: TransitRoute[] }>('/admin/routes'),
        apiRequest<{ buses: Array<{ id: string; busNumber: string; busName: string }> }>('/admin/buses'),
      ]);
      setRoutes(rRes.routes);
      setBuses(bRes.buses);
      if (!selectedRouteId && rRes.routes[0]) {
        setSelectedRouteId(rRes.routes[0].id);
      }
    } catch (err) {
      notify('error', 'Failed to load routes', err instanceof ApiError ? err.message : undefined);
    }
  }, [notify, selectedRouteId]);

  useEffect(() => {
    void load();
  }, []);

  const selectedRoute = routes.find((r) => r.id === selectedRouteId) ?? null;

  useEffect(() => {
    if (!selectedRoute) {
      setDraftStops([]);
      return;
    }
    setDraftStops(
      selectedRoute.stops.map((s) => ({
        id: s.id,
        stopName: s.stopName,
        landmark: s.landmark ?? '',
        latitude: s.latitude,
        longitude: s.longitude,
        expectedOffsetMins: s.expectedOffsetMins !== null ? String(s.expectedOffsetMins) : '',
      })),
    );
  }, [selectedRouteId, routes]);

  const handleGeocodeSearch = async (e: FormEvent) => {
    e.preventDefault();
    if (geoQuery.trim().length < 2) return;
    setSearchingGeo(true);
    try {
      const res = await apiRequest<{ results: GeocodeHit[] }>(
        `/admin/geocode?q=${encodeURIComponent(geoQuery)}`,
      );
      setGeoResults(res.results);
      if (res.results.length === 0) notify('info', 'No locations found');
    } catch {
      notify('error', 'Location search unavailable');
    } finally {
      setSearchingGeo(false);
    }
  };

  const addStop = (stopName: string, lat: number, lng: number, landmark = '') => {
    setDraftStops((prev) => [
      ...prev,
      { stopName, landmark, latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)), expectedOffsetMins: '' },
    ]);
    setFocusPoint({ lat, lng, zoom: 14 });
  };

  const moveStop = (index: number, delta: -1 | 1) => {
    setDraftStops((prev) => {
      const nextIdx = index + delta;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const updateStop = (index: number, patch: Partial<EditableStop>) => {
    setDraftStops((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  };

  const removeStop = (index: number) => {
    setDraftStops((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSaveStops = async () => {
    if (!selectedRoute) return;
    if (draftStops.some((s) => !s.stopName.trim())) {
      notify('error', 'Every stop must have a name');
      return;
    }
    setSavingStops(true);
    try {
      const res = await apiRequest<{ route: TransitRoute }>(`/admin/routes/${selectedRoute.id}/stops`, {
        method: 'PUT',
        body: JSON.stringify({
          stops: draftStops.map((s) => ({
            id: s.id,
            stopName: s.stopName.trim(),
            landmark: s.landmark.trim() || null,
            latitude: s.latitude,
            longitude: s.longitude,
            expectedOffsetMins: s.expectedOffsetMins ? Number(s.expectedOffsetMins) : null,
          })),
        }),
      });
      setRoutes((prev) => prev.map((r) => (r.id === selectedRoute.id ? res.route : r)));
      notify('success', 'Route stops saved', 'Road route polyline and student arrivals updated.');
    } catch (err) {
      notify('error', 'Failed to save stops', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSavingStops(false);
    }
  };

  const handleCreateRoute = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ route: TransitRoute }>('/admin/routes', {
        method: 'POST',
        body: JSON.stringify({
          ...newRoute,
          busId: newRoute.busId || undefined,
        }),
      });
      setCreateOpen(false);
      setNewRoute({ routeCode: '', name: '', description: '', direction: 'TO_COLLEGE', colorHex: '#0D3B2E', busId: '' });
      await load();
      setSelectedRouteId(res.route.id);
      notify('success', 'Route created', 'Click on the map or search to add stops.');
    } catch (err) {
      notify('error', 'Create route failed', err instanceof ApiError ? err.message : undefined);
    }
  };

  const handleDeleteRoute = async () => {
    if (!selectedRoute) return;
    if (!window.confirm(`Delete route ${selectedRoute.routeCode} and all its stops?`)) return;
    await apiRequest(`/admin/routes/${selectedRoute.id}`, { method: 'DELETE' });
    setSelectedRouteId('');
    await load();
    notify('success', 'Route deleted');
  };

  return (
    <AppShell
      title="Map-Based Route & Stop Builder"
      subtitle="Select a route, search or click directly on the map to add ordered bus stops"
      actions={
        <div className="flex gap-2">
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => setCreateOpen(true)}>
            New Route
          </Button>
          {selectedRoute && (
            <Button variant="primary" loading={savingStops} icon={<Save className="h-4 w-4" />} onClick={handleSaveStops}>
              Save Stops
            </Button>
          )}
        </div>
      }
    >
      {/* Route selector strip */}
      <Card padded={false} className="mb-5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {routes.map((r) => (
              <button
                key={r.id}
                onClick={() => setSelectedRouteId(r.id)}
                className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
                  selectedRouteId === r.id
                    ? 'border-[#0D3B2E] bg-[#E0F5EC] text-[#0D3B2E]'
                    : 'border-[#DCE6E1] bg-white text-[#475569] hover:border-[#8ED1B4]'
                }`}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: r.colorHex }} />
                <span>{r.routeCode}</span>
                <span className="hidden text-[10px] font-normal text-[#64748B] sm:inline">
                  ({r.stops.length} stops)
                </span>
              </button>
            ))}
          </div>
          {selectedRoute && (
            <div className="flex items-center gap-2">
              <Badge tone="blue">{directionLabel(selectedRoute.direction)}</Badge>
              <button
                onClick={handleDeleteRoute}
                className="cursor-pointer rounded-lg p-1.5 text-[#64748B] hover:bg-rose-50 hover:text-rose-700"
                title="Delete selected route"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </Card>

      {/* Builder grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Map & location search */}
        <div className="space-y-4 lg:col-span-7">
          <Card className="p-4">
            <form onSubmit={handleGeocodeSearch} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
                <input
                  type="text"
                  value={geoQuery}
                  onChange={(e) => setGeoQuery(e.target.value)}
                  placeholder="Search a location to add as a stop (e.g. Adyar Signal, Chennai)…"
                  className="w-full rounded-xl border border-[#D1DFD8] bg-white py-2 pl-9 pr-3 text-sm text-[#0C211B] placeholder:text-[#94A3B8] focus:border-[#0D3B2E] focus:outline-none"
                />
              </div>
              <Button type="submit" variant="secondary" loading={searchingGeo}>
                Search
              </Button>
            </form>

            {geoResults.length > 0 && (
              <div className="mt-3 max-h-44 space-y-1.5 overflow-y-auto border-t border-[#E5ECE8] pt-3">
                {geoResults.map((hit, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 rounded-xl border border-[#E5ECE8] bg-[#F8FBFA] px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[#0C211B]">{hit.name}</p>
                      <p className="truncate text-[10px] text-[#64748B]">{hit.displayName}</p>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => {
                        addStop(hit.name, hit.lat, hit.lng);
                        setGeoResults([]);
                        setGeoQuery('');
                      }}
                    >
                      Add
                    </Button>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-2 text-[11px] text-[#64748B]">
              Tip: Click anywhere on the map below to drop a new bus stop with exact GPS coordinates.
            </p>
          </Card>

          <TransitMap
            polylines={
              selectedRoute && draftStops.length >= 2
                ? [
                    {
                      id: selectedRoute.id,
                      color: selectedRoute.colorHex,
                      points:
                        selectedRoute.polyline.length >= 2 && draftStops.length === selectedRoute.stops.length
                          ? selectedRoute.polyline
                          : draftStops.map((s) => [s.latitude, s.longitude]),
                      weight: 4.5,
                    },
                  ]
                : []
            }
            stops={draftStops.map((s, idx) => ({
              id: s.id ?? `draft-${idx}`,
              stopName: s.stopName,
              sequenceOrder: idx + 1,
              lat: s.latitude,
              lng: s.longitude,
              routeColor: selectedRoute?.colorHex ?? '#0D3B2E',
              landmark: s.landmark,
            }))}
            focusPoint={focusPoint}
            onMapClick={(lat, lng) => {
              if (!selectedRoute) {
                notify('info', 'Create or select a route first');
                return;
              }
              addStop(`Stop ${draftStops.length + 1}`, lat, lng);
              notify('info', 'Stop added', 'Rename it on the right and click Save Stops.');
            }}
            heightClass="map-height-driver"
            showLegend={false}
          />
        </div>

        {/* Ordered stops editor */}
        <Card className="flex flex-col lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <RouteIcon className="h-4 w-4 text-[#0D3B2E]" />
              <h3 className="text-sm font-bold text-[#0C211B]">
                {selectedRoute ? `${selectedRoute.routeCode} · Stop Sequence` : 'Stop Sequence'}
              </h3>
            </div>
            <span className="text-xs font-semibold text-[#64748B]">{draftStops.length} stops</span>
          </div>

          {draftStops.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[#BCE5D3] bg-[#F8FBFA] p-8 text-center">
              <MapPin className="mb-2 h-6 w-6 text-[#0D3B2E]" />
              <p className="text-xs font-bold text-[#0C211B]">No stops yet</p>
              <p className="mt-1 text-[11px] text-[#64748B]">Search a location or click directly on the map to add your first stop.</p>
            </div>
          ) : (
            <div className="max-h-[480px] space-y-2.5 overflow-y-auto pr-1">
              {draftStops.map((s, idx) => (
                <div key={s.id ?? `draft-${idx}`} className="rounded-xl border border-[#DCE6E1] bg-[#F8FBFA] p-3">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0D3B2E] text-[11px] font-bold text-white">
                      {idx + 1}
                    </span>
                    <input
                      type="text"
                      value={s.stopName}
                      onChange={(e) => updateStop(idx, { stopName: e.target.value })}
                      className="min-w-0 flex-1 rounded-lg border border-[#D1DFD8] bg-white px-2.5 py-1 text-xs font-bold text-[#0C211B] focus:border-[#0D3B2E] focus:outline-none"
                      placeholder="Stop name"
                    />
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        onClick={() => moveStop(idx, -1)}
                        disabled={idx === 0}
                        className="cursor-pointer rounded p-1 text-[#475569] hover:bg-[#E0F5EC] disabled:opacity-30"
                        title="Move up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => moveStop(idx, 1)}
                        disabled={idx === draftStops.length - 1}
                        className="cursor-pointer rounded p-1 text-[#475569] hover:bg-[#E0F5EC] disabled:opacity-30"
                        title="Move down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => removeStop(idx)}
                        className="cursor-pointer rounded p-1 text-[#475569] hover:bg-rose-50 hover:text-rose-700"
                        title="Remove stop"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={s.landmark}
                      onChange={(e) => updateStop(idx, { landmark: e.target.value })}
                      placeholder="Landmark"
                      className="col-span-2 rounded-lg border border-[#DCE6E1] bg-white px-2 py-1 text-[11px] text-[#475569] focus:border-[#0D3B2E] focus:outline-none"
                    />
                    <input
                      type="number"
                      value={s.expectedOffsetMins}
                      onChange={(e) => updateStop(idx, { expectedOffsetMins: e.target.value })}
                      placeholder="+min"
                      className="rounded-lg border border-[#DCE6E1] bg-white px-2 py-1 text-[11px] text-[#475569] focus:border-[#0D3B2E] focus:outline-none"
                    />
                  </div>
                  <p className="mt-1.5 font-mono text-[10px] text-[#64748B]">
                    {s.latitude.toFixed(5)}, {s.longitude.toFixed(5)}
                  </p>
                </div>
              ))}
            </div>
          )}

          {selectedRoute && (
            <div className="mt-4 border-t border-[#E5ECE8] pt-3">
              <Button className="w-full" loading={savingStops} icon={<Save className="h-4 w-4" />} onClick={handleSaveStops}>
                Save Ordered Stops & Recompute Road Route
              </Button>
            </div>
          )}
        </Card>
      </div>

      {/* Create Route Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create New Route">
        <form onSubmit={handleCreateRoute} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Route Code"
              placeholder="e.g. RT-VEL-TO"
              value={newRoute.routeCode}
              onChange={(e) => setNewRoute({ ...newRoute, routeCode: e.target.value })}
              required
            />
            <Select
              label="Direction"
              value={newRoute.direction}
              onChange={(e) => setNewRoute({ ...newRoute, direction: e.target.value })}
            >
              <option value="TO_COLLEGE">To College</option>
              <option value="FROM_COLLEGE">From College</option>
              <option value="LOOP">Campus Loop</option>
            </Select>
          </div>
          <Input
            label="Route Name"
            placeholder="e.g. Velachery Express (To College)"
            value={newRoute.name}
            onChange={(e) => setNewRoute({ ...newRoute, name: e.target.value })}
            required
          />
          <Input
            label="Description"
            placeholder="Optional corridor notes"
            value={newRoute.description}
            onChange={(e) => setNewRoute({ ...newRoute, description: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Line Color"
              type="color"
              value={newRoute.colorHex}
              onChange={(e) => setNewRoute({ ...newRoute, colorHex: e.target.value })}
              className="h-10 p-1"
            />
            <Select
              label="Assign Bus (optional)"
              value={newRoute.busId}
              onChange={(e) => setNewRoute({ ...newRoute, busId: e.target.value })}
            >
              <option value="">— Assign later —</option>
              {buses.map((b) => (
                <option key={b.id} value={b.id}>{b.busNumber} · {b.busName}</option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit">Create route</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
