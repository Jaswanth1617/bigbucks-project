import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, Search, KeyRound, Power, Pencil, Copy } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { apiRequest, ApiError } from '../../lib/api';
import { useToast } from '../../context/ToastContext';

type Tab = 'students' | 'teachers' | 'drivers';

export function UserManagementPage() {
  const { notify } = useToast();
  const [tab, setTab] = useState<Tab>('students');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<any[]>([]);
  const [buses, setBuses] = useState<Array<{ id: string; busNumber: string; busName: string }>>([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const [tempPwBanner, setTempPwBanner] = useState<{ label: string; password: string } | null>(null);

  const [form, setForm] = useState({
    idCode: '',
    name: '',
    department: '',
    yearOfStudy: '1',
    licenseNumber: '',
    busId: '',
    email: '',
    phone: '',
    password: '',
  });

  const load = useCallback(async () => {
    const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
    const [listRes, busRes] = await Promise.all([
      apiRequest<any>(`/admin/${tab}${qs}`),
      apiRequest<{ buses: Array<{ id: string; busNumber: string; busName: string }> }>('/admin/buses'),
    ]);
    setRows(listRes[tab] ?? []);
    setBuses(busRes.buses);
  }, [tab, q]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ idCode: '', name: '', department: '', yearOfStudy: '1', licenseNumber: '', busId: '', email: '', phone: '', password: '' });
    setModalOpen(true);
  };

  const openEdit = (row: any) => {
    setEditing(row);
    setForm({
      idCode: tab === 'students' ? row.registrationNumber : tab === 'teachers' ? row.teacherId : '',
      name: tab === 'students' ? row.studentName : tab === 'teachers' ? row.teacherName : row.driverName,
      department: row.department ?? '',
      yearOfStudy: row.yearOfStudy ? String(row.yearOfStudy) : '1',
      licenseNumber: row.licenseNumber ?? '',
      busId: row.assignments?.[0]?.bus?.id ?? '',
      email: row.user?.email ?? '',
      phone: row.user?.phone ?? row.phone ?? '',
      password: '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      let body: Record<string, unknown> = {};
      if (tab === 'students') {
        body = {
          registrationNumber: form.idCode,
          studentName: form.name,
          department: form.department || undefined,
          yearOfStudy: Number(form.yearOfStudy),
          email: form.email || undefined,
          phone: form.phone || undefined,
          ...(!editing && form.password ? { password: form.password } : {}),
        };
      } else if (tab === 'teachers') {
        body = {
          teacherId: form.idCode,
          teacherName: form.name,
          department: form.department || undefined,
          email: form.email || undefined,
          phone: form.phone || undefined,
          ...(!editing && form.password ? { password: form.password } : {}),
        };
      } else {
        body = {
          driverName: form.name,
          licenseNumber: form.licenseNumber || undefined,
          busId: form.busId || (editing ? null : undefined),
          email: form.email || undefined,
          phone: form.phone || undefined,
          ...(!editing && form.password ? { password: form.password } : {}),
        };
      }

      if (editing) {
        await apiRequest(`/admin/${tab}/${editing.id}`, { method: 'PATCH', body: JSON.stringify(body) });
        notify('success', 'Account updated');
      } else {
        const res = await apiRequest<{ temporaryPassword: string }>(`/admin/${tab}`, { method: 'POST', body: JSON.stringify(body) });
        setTempPwBanner({ label: form.name, password: res.temporaryPassword });
        notify('success', 'Account created', 'Temporary password displayed above the table.');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      notify('error', 'Save failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (row: any) => {
    await apiRequest(`/admin/${tab}/${row.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !row.user?.isActive }),
    });
    notify('info', row.user?.isActive ? 'Account disabled' : 'Account activated');
    await load();
  };

  const resetPassword = async (row: any) => {
    const label = row.studentName || row.teacherName || row.driverName;
    const res = await apiRequest<{ temporaryPassword: string }>(`/admin/${tab}/${row.id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    setTempPwBanner({ label, password: res.temporaryPassword });
    notify('success', 'Temporary password generated');
  };

  return (
    <AppShell
      title="User Account Management"
      subtitle="Create, edit, activate, and reset passwords for students, teachers, and drivers"
      actions={
        <Button icon={<Plus className="h-4 w-4" />} onClick={openCreate}>
          Add {tab === 'students' ? 'Student' : tab === 'teachers' ? 'Teacher' : 'Driver'}
        </Button>
      }
    >
      {tempPwBanner && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#BCE5D3] bg-[#E0F5EC] px-4 py-3 text-xs text-[#0D3B2E]">
          <div>
            Temporary password for <strong>{tempPwBanner.label}</strong>:{' '}
            <code className="ml-1 rounded bg-white px-2 py-0.5 font-mono font-bold text-[#0D3B2E]">
              {tempPwBanner.password}
            </code>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon={<Copy className="h-3 w-3" />}
              onClick={() => {
                void navigator.clipboard.writeText(tempPwBanner.password);
                notify('info', 'Copied to clipboard');
              }}
            >
              Copy
            </Button>
            <button onClick={() => setTempPwBanner(null)} className="cursor-pointer font-semibold hover:underline">
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Tabs + Search */}
      <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="inline-flex rounded-xl border border-[#DCE6E1] bg-white p-1">
          {(['students', 'teachers', 'drivers'] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => {
                setTab(t);
                setTempPwBanner(null);
              }}
              className={`cursor-pointer rounded-lg px-4 py-1.5 text-xs font-bold capitalize transition-colors ${
                tab === t ? 'bg-[#0D3B2E] text-white' : 'text-[#475569] hover:bg-[#F4F7F5]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={`Search ${tab}…`}
            className="w-full rounded-xl border border-[#D1DFD8] bg-white py-2 pl-9 pr-3 text-sm text-[#0C211B] focus:border-[#0D3B2E] focus:outline-none"
          />
        </div>
      </div>

      <Card padded={false} className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5ECE8] bg-[#F8FBFA] text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-4 py-3">{tab === 'students' ? 'Reg No' : tab === 'teachers' ? 'Teacher ID' : 'Assigned Bus'}</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">{tab === 'drivers' ? 'License / Phone' : 'Department'}</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECF2EF]">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-[#F8FBFA]">
                  <td className="px-4 py-3 font-mono font-semibold text-[#0D3B2E]">
                    {tab === 'students'
                      ? r.registrationNumber
                      : tab === 'teachers'
                        ? r.teacherId
                        : r.assignments?.[0]?.bus
                          ? `${r.assignments[0].bus.busNumber} · ${r.assignments[0].bus.busName}`
                          : 'Unassigned'}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-bold text-[#0C211B]">{r.studentName || r.teacherName || r.driverName}</p>
                    <p className="text-[10px] text-[#64748B]">{r.user?.email || '—'}</p>
                  </td>
                  <td className="px-4 py-3 text-[#475569]">
                    {tab === 'drivers' ? `${r.licenseNumber || '—'} · ${r.phone || r.user?.phone || '—'}` : r.department || '—'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      <Badge tone={r.user?.isActive ? 'green' : 'slate'}>
                        {r.user?.isActive ? 'Active' : 'Disabled'}
                      </Badge>
                      {r.user?.mustChangePassword && <Badge tone="amber">Temp PW</Badge>}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <button onClick={() => openEdit(r)} className="cursor-pointer rounded-lg p-1.5 text-[#475569] hover:bg-[#E0F5EC] hover:text-[#0D3B2E]" title="Edit">
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => resetPassword(r)} className="cursor-pointer rounded-lg p-1.5 text-[#475569] hover:bg-[#E0F5EC] hover:text-[#0D3B2E]" title="Reset password">
                        <KeyRound className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => toggleActive(r)} className="cursor-pointer rounded-lg p-1.5 text-[#475569] hover:bg-amber-50 hover:text-amber-700" title="Enable/Disable">
                        <Power className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={`${editing ? 'Edit' : 'Create'} ${tab === 'students' ? 'Student' : tab === 'teachers' ? 'Teacher' : 'Driver'}`}
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          {tab !== 'drivers' && (
            <Input
              label={tab === 'students' ? 'Registration Number' : 'Teacher ID'}
              value={form.idCode}
              onChange={(e) => setForm({ ...form, idCode: e.target.value })}
              required
            />
          )}
          <Input
            label="Full Name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
          />
          {tab === 'drivers' ? (
            <>
              <Select label="Assign Bus" value={form.busId} onChange={(e) => setForm({ ...form, busId: e.target.value })}>
                <option value="">— Unassigned —</option>
                {buses.map((b) => (
                  <option key={b.id} value={b.id}>{b.busNumber} · {b.busName}</option>
                ))}
              </Select>
              <Input label="License Number" value={form.licenseNumber} onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })} />
            </>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Input label="Department" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
              {tab === 'students' && (
                <Input label="Year" type="number" min="1" max="5" value={form.yearOfStudy} onChange={(e) => setForm({ ...form, yearOfStudy: e.target.value })} />
              )}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Input label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          {!editing && (
            <Input
              label="Initial Password (leave blank to auto-generate)"
              type="text"
              placeholder="Auto-generates secure temporary password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>{editing ? 'Save changes' : 'Create account'}</Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
