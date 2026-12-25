import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, Pencil, Trash2, Power, Bus as BusIcon } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { apiRequest, ApiError } from '../../lib/api';
import { useToast } from '../../context/ToastContext';

interface BusRow {
  id: string;
  busNumber: string;
  busName: string;
  registrationPlate: string | null;
  capacity: number;
  isActive: boolean;
  currentRouteId: string | null;
  currentRoute: { id: string; routeCode: string; name: string } | null;
  activeDriver: { id: string; driverName: string; phone: string | null } | null;
  activeTrip: { id: string; status: string; isSimulated: boolean } | null;
}

interface RouteOpt {
  id: string;
  routeCode: string;
  name: string;
}

interface DriverOpt {
  id: string;
  driverName: string;
}

export function BusManagementPage() {
  const { notify } = useToast();
  const [buses, setBuses] = useState<BusRow[]>([]);
  const [routes, setRoutes] = useState<RouteOpt[]>([]);
  const [drivers, setDrivers] = useState<DriverOpt[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BusRow | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    busNumber: '',
    busName: '',
    registrationPlate: '',
    capacity: '48',
    currentRouteId: '',
    driverId: '',
  });

  const load = useCallback(async () => {
    try {
      const [b, r, d] = await Promise.all([
        apiRequest<{ buses: BusRow[] }>('/admin/buses'),
        apiRequest<{ routes: RouteOpt[] }>('/admin/routes'),
        apiRequest<{ drivers: DriverOpt[] }>('/admin/drivers'),
      ]);
      setBuses(b.buses);
      setRoutes(r.routes);
      setDrivers(d.drivers);
    } catch (err) {
      notify('error', 'Failed to load buses', err instanceof ApiError ? err.message : undefined);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ busNumber: '', busName: '', registrationPlate: '', capacity: '48', currentRouteId: '', driverId: '' });
    setModalOpen(true);
  };

  const openEdit = (b: BusRow) => {
    setEditing(b);
    setForm({
      busNumber: b.busNumber,
      busName: b.busName,
      registrationPlate: b.registrationPlate ?? '',
      capacity: String(b.capacity),
      currentRouteId: b.currentRouteId ?? '',
      driverId: b.activeDriver?.id ?? '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        busNumber: form.busNumber,
        busName: form.busName,
        registrationPlate: form.registrationPlate || null,
        capacity: Number(form.capacity),
        currentRouteId: form.currentRouteId || null,
        driverId: form.driverId || null,
      };
      if (editing) {
        await apiRequest(`/admin/buses/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        notify('success', 'Bus updated');
      } else {
        await apiRequest('/admin/buses', { method: 'POST', body: JSON.stringify(payload) });
        notify('success', 'Bus created');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      notify('error', 'Save failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (b: BusRow) => {
    await apiRequest(`/admin/buses/${b.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !b.isActive }),
    });
    notify('info', b.isActive ? `${b.busNumber} deactivated` : `${b.busNumber} activated`);
    await load();
  };

  const handleDelete = async (b: BusRow) => {
    if (!window.confirm(`Delete bus ${b.busNumber} (${b.busName})? This cannot be undone.`)) return;
    await apiRequest(`/admin/buses/${b.id}`, { method: 'DELETE' });
    notify('success', 'Bus deleted');
    await load();
  };

  return (
    <AppShell
      title="Bus Management"
      subtitle="Add buses, assign drivers, and link each bus to its route"
      actions={
        <Button icon={<Plus className="h-4 w-4" />} onClick={openCreate}>
          Add Bus
        </Button>
      }
    >
      <Card padded={false} className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5ECE8] bg-[#F8FBFA] text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-4 py-3">Bus</th>
                <th className="px-4 py-3">Plate / Cap</th>
                <th className="px-4 py-3">Assigned Route</th>
                <th className="px-4 py-3">Assigned Driver</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECF2EF]">
              {buses.map((b) => (
                <tr key={b.id} className="hover:bg-[#F8FBFA]">
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E0F5EC] text-[#0D3B2E]">
                        <BusIcon className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="font-bold text-[#0C211B]">{b.busNumber}</p>
                        <p className="text-[11px] text-[#64748B]">{b.busName}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <p className="font-mono text-[11px] text-[#0C211B]">{b.registrationPlate || '—'}</p>
                    <p className="text-[10px] text-[#64748B]">{b.capacity} seats</p>
                  </td>
                  <td className="px-4 py-3.5">
                    {b.currentRoute ? (
                      <div>
                        <p className="font-semibold text-[#0D3B2E]">{b.currentRoute.routeCode}</p>
                        <p className="text-[10px] text-[#64748B]">{b.currentRoute.name}</p>
                      </div>
                    ) : (
                      <span className="text-amber-700">Unassigned</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-[#0C211B]">
                    {b.activeDriver ? b.activeDriver.driverName : <span className="text-amber-700">Unassigned</span>}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex flex-wrap gap-1">
                      <Badge tone={b.isActive ? 'green' : 'slate'}>{b.isActive ? 'Active' : 'Inactive'}</Badge>
                      {b.activeTrip && (
                        <Badge tone={b.activeTrip.isSimulated ? 'amber' : 'blue'}>
                          {b.activeTrip.isSimulated ? 'Sim Trip' : 'Live Trip'}
                        </Badge>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex justify-end gap-1.5">
                      <button
                        onClick={() => openEdit(b)}
                        className="cursor-pointer rounded-lg p-1.5 text-[#475569] hover:bg-[#E0F5EC] hover:text-[#0D3B2E]"
                        title="Edit"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => toggleActive(b)}
                        className="cursor-pointer rounded-lg p-1.5 text-[#475569] hover:bg-amber-50 hover:text-amber-700"
                        title={b.isActive ? 'Deactivate' : 'Activate'}
                      >
                        <Power className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(b)}
                        className="cursor-pointer rounded-lg p-1.5 text-[#475569] hover:bg-rose-50 hover:text-rose-700"
                        title="Delete"
                      >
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Edit ${editing.busNumber}` : 'Add New Bus'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Input label="Bus Number" placeholder="e.g. TN05" value={form.busNumber} onChange={(e) => setForm({ ...form, busNumber: e.target.value })} required />
            <Input label="Capacity" type="number" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} required />
          </div>
          <Input label="Bus Name" placeholder="e.g. Velachery Express" value={form.busName} onChange={(e) => setForm({ ...form, busName: e.target.value })} required />
          <Input label="Registration Plate" placeholder="e.g. TN-01-CB-4405" value={form.registrationPlate} onChange={(e) => setForm({ ...form, registrationPlate: e.target.value })} />
          <Select label="Assigned Route" value={form.currentRouteId} onChange={(e) => setForm({ ...form, currentRouteId: e.target.value })}>
            <option value="">— No route assigned —</option>
            {routes.map((r) => (
              <option key={r.id} value={r.id}>{r.routeCode} · {r.name}</option>
            ))}
          </Select>
          <Select label="Assigned Driver" value={form.driverId} onChange={(e) => setForm({ ...form, driverId: e.target.value })}>
            <option value="">— No driver assigned —</option>
            {drivers.map((d) => (
              <option key={d.id} value={d.id}>{d.driverName}</option>
            ))}
          </Select>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>{editing ? 'Save changes' : 'Create bus'}</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
