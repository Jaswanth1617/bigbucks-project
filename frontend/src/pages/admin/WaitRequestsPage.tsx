import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { apiRequest } from '../../lib/api';
import { useSocket } from '../../context/SocketContext';
import { formatRelativeTime } from '../../lib/format';

interface AdminWaitRow {
  id: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED';
  studentWalkEtaSecs: number;
  busEtaAtRequestSecs: number;
  requestedWaitSeconds: number;
  driverNote: string | null;
  createdAt: string;
  bus: { busNumber: string; busName: string };
  stop: { stopName: string; route: { routeCode: string; name: string } };
  student: { studentName: string; registrationNumber: string; department: string | null };
}

export function WaitRequestsPage() {
  const { socket } = useSocket();
  const [rows, setRows] = useState<AdminWaitRow[]>([]);
  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED'>('ALL');

  const load = useCallback(async () => {
    const qs = filter === 'ALL' ? '' : `?status=${filter}`;
    const res = await apiRequest<{ waitRequests: AdminWaitRow[] }>(`/admin/wait-requests${qs}`);
    setRows(res.waitRequests);
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!socket) return;
    const onWait = () => void load();
    socket.on('wait:admin', onWait);
    return () => {
      socket.off('wait:admin', onWait);
    };
  }, [socket, load]);

  return (
    <AppShell
      title="Wait Request Logs"
      subtitle="Audit student-to-driver one-minute waiting requests and outcomes"
      actions={
        <Button variant="secondary" size="sm" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={() => void load()}>
          Refresh
        </Button>
      }
    >
      <div className="mb-4 inline-flex flex-wrap rounded-xl border border-[#DCE6E1] bg-white p-1">
        {(['ALL', 'PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED'] as const).map((st) => (
          <button
            key={st}
            onClick={() => setFilter(st)}
            className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
              filter === st ? 'bg-[#0D3B2E] text-white' : 'text-[#475569] hover:bg-[#F4F7F5]'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      <Card padded={false} className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5ECE8] bg-[#F8FBFA] text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Bus</th>
                <th className="px-4 py-3">Stop / Route</th>
                <th className="px-4 py-3">Walk / Bus ETA</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Submitted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECF2EF]">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[#64748B]">
                    No wait requests match this filter.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F8FBFA]">
                    <td className="px-4 py-3">
                      <p className="font-bold text-[#0C211B]">{r.student.studentName}</p>
                      <p className="font-mono text-[10px] text-[#64748B]">{r.student.registrationNumber}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-bold text-[#0D3B2E]">{r.bus.busNumber}</p>
                      <p className="text-[10px] text-[#64748B]">{r.bus.busName}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#0C211B]">{r.stop.stopName}</p>
                      <p className="text-[10px] text-[#64748B]">{r.stop.route.routeCode}</p>
                    </td>
                    <td className="px-4 py-3 text-[#475569]">
                      Walk ~{Math.max(1, Math.round(r.studentWalkEtaSecs / 60))}m · Bus ~{Math.max(1, Math.round(r.busEtaAtRequestSecs / 60))}m
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        tone={
                          r.status === 'ACCEPTED'
                            ? 'green'
                            : r.status === 'PENDING'
                              ? 'blue'
                              : r.status === 'DECLINED'
                                ? 'amber'
                                : 'slate'
                        }
                      >
                        {r.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-[#64748B]">{formatRelativeTime(r.createdAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </AppShell>
  );
}
