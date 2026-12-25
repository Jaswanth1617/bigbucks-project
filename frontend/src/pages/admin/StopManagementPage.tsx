import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { MapPin, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { apiRequest, ApiError } from '../../lib/api';
import { useToast } from '../../context/ToastContext';

interface StopRow {
  id: string;
  routeId: string;
  stopName: string;
  landmark: string | null;
  latitude: number;
  longitude: number;
  sequenceOrder: number;
  expectedOffsetMins: number | null;
  route: { id: string; routeCode: string; name: string; colorHex: string };
}

export function StopManagementPage() {
  const { notify } = useToast();
  const [stops, setStops] = useState<StopRow[]>([]);
  const [routes, setRoutes] = useState<Array<{ id: string; routeCode: string; name: string }>>([]);
  const [q, setQ] = useState('');
  const [routeFilter, setRouteFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StopRow | null>(null);
  const [form, setForm] = useState({
    routeId: '',
    stopName: '',
    landmark: '',
    latitude: '12.9009',
    longitude: '80.2279',
    expectedOffsetMins: '',
  });

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (routeFilter) params.set('routeId', routeFilter);
    const [s, r] = await Promise.all([
      apiRequest<{ stops: StopRow[] }>(`/admin/stops?${params.toString()}`),
      apiRequest<{ routes: Array<{ id: string; routeCode: string; name: string }> }>('/admin/routes'),
    ]);
    setStops(s.stops);
    setRoutes(r.routes);
  }, [q, routeFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ routeId: routes[0]?.id ?? '', stopName: '', landmark: '', latitude: '12.9009', longitude: '80.2279', expectedOffsetMins: '' });
    setModalOpen(true);
  };

  const openEdit = (s: StopRow) => {
    setEditing(s);
    setForm({
      routeId: s.routeId,
      stopName: s.stopName,
      landmark: s.landmark ?? '',
      latitude: String(s.latitude),
      longitude: String(s.longitude),
      expectedOffsetMins: s.expectedOffsetMins !== null ? String(s.expectedOffsetMins) : '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        routeId: form.routeId,
        stopName: form.stopName,
        landmark: form.landmark || null,
        latitude: Number(form.latitude),
        longitude: Number(form.longitude),
        expectedOffsetMins: form.expectedOffsetMins ? Number(form.expectedOffsetMins) : null,
      };
      if (editing) {
        await apiRequest(`/admin/stops/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        notify('success', 'Stop updated');
      } else {
        await apiRequest('/admin/stops', { method: 'POST', body: JSON.stringify(payload) });
        notify('success', 'Stop added');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      notify('error', 'Failed to save stop', err instanceof ApiError ? err.message : undefined);
    }
  };

  const handleDelete = async (s: StopRow) => {
    if (!window.confirm(`Delete stop "${s.stopName}" from ${s.route.routeCode}?`)) return;
    await apiRequest(`/admin/stops/${s.id}`, { method: 'DELETE' });
    notify('success', 'Stop removed');
    await load();
  };

  return (
    <AppShell
      title="Bus Stop Directory"
      subtitle="Search, edit, or add individual stops across all routes"
      actions={
        <Button icon={<Plus className="h-4 w-4" />} onClick={openCreate}>
          Add Stop
        </Button>
      }
    >
      <Card padded={false} className="mb-4 p-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search stop name or landmark…"
              className="w-full rounded-xl border border-[#D1DFD8] bg-white py-2 pl-9 pr-3 text-sm text-[#0C211B] focus:border-[#0D3B2E] focus:outline-none"
            />
          </div>
          <select
            value={routeFilter}
            onChange={(e) => setRouteFilter(e.target.value)}
            className="rounded-xl border border-[#D1DFD8] bg-white px-3 py-2 text-sm text-[#0C211B]"
          >
            <option value="">All routes</option>
            {routes.map((r) => (
              <option key={r.id} value={r.id}>{r.routeCode} · {r.name}</option>
            ))}
          </select>
        </div>
      </Card>

      <Card padded={false} className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5ECE8] bg-[#F8FBFA] text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-4 py-3">Seq</th>
                <th className="px-4 py-3">Stop Name</th>
                <th className="px-4 py-3">Route</th>
                <th className="px-4 py-3">Coordinates</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECF2EF]">
              {stops.map((s) => (
                <tr key={s.id} className="hover:bg-[#F8FBFA]">
                  <td className="px-4 py-3">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#E0F5EC] text-[11px] font-bold text-[#0D3B2E]">
                      {s.sequenceOrder}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <MapPin className="h-3.5 w-3.5 text-[#0D3B2E]" />
                      <div>
                        <p className="font-bold text-[#0C211B]">{s.stopName}</p>
                        <p className="text-[10px] text-[#64748B]">{s.landmark || '—'}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone="blue">{s.route.routeCode}</Badge>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-[#475569]">
                    {s.latitude.toFixed(5)}, {s.longitude.toFixed(5)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      <button onClick={() => openEdit(s)} className="cursor-pointer rounded-lg p-1.5 text-[#475569] hover:bg-[#E0F5EC] hover:text-[#0D3B2E]">
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => handleDelete(s)} className="cursor-pointer rounded-lg p-1.5 text-[#475569] hover:bg-rose-50 hover:text-rose-700">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Bus Stop' : 'Add Bus Stop'}>
        <form onSubmit={handleSave} className="space-y-4">
          {!editing && (
            <Select label="Route" value={form.routeId} onChange={(e) => setForm({ ...form, routeId: e.target.value })} required>
              {routes.map((r) => (
                <option key={r.id} value={r.id}>{r.routeCode} · {r.name}</option>
              ))}
            </Select>
          )}
          <Input label="Stop Name" value={form.stopName} onChange={(e) => setForm({ ...form, stopName: e.target.value })} required />
          <Input label="Landmark" value={form.landmark} onChange={(e) => setForm({ ...form, landmark: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Latitude" type="number" step="any" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} required />
            <Input label="Longitude" type="number" step="any" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} required />
          </div>
          <Input label="Expected offset (mins from start)" type="number" value={form.expectedOffsetMins} onChange={(e) => setForm({ ...form, expectedOffsetMins: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit">{editing ? 'Save changes' : 'Add stop'}</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
