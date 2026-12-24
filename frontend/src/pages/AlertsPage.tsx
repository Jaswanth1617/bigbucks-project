import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, Clock, Info, Radio, AlertTriangle } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { Card, EmptyState, Skeleton } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { apiRequest } from '../lib/api';
import { useSocket } from '../context/SocketContext';
import { formatRelativeTime } from '../lib/format';

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

type FilterKey = 'ALL' | 'UNREAD' | 'WAIT' | 'SYSTEM';

export function AlertsPage() {
  const { socket } = useSocket();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterKey>('ALL');

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{ notifications: NotificationItem[] }>('/profile/notifications');
      setNotifications(res.notifications);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!socket) return;
    const onRefresh = () => void load();
    socket.on('wait:request', onRefresh);
    socket.on('wait:update', onRefresh);
    socket.on('wait:admin', onRefresh);
    socket.on('trip:status', onRefresh);
    return () => {
      socket.off('wait:request', onRefresh);
      socket.off('wait:update', onRefresh);
      socket.off('wait:admin', onRefresh);
      socket.off('trip:status', onRefresh);
    };
  }, [socket, load]);

  const markRead = async (id: string) => {
    await apiRequest(`/profile/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  const markAllRead = async () => {
    await apiRequest('/profile/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const filtered = notifications.filter((n) => {
    if (filter === 'UNREAD') return !n.isRead;
    if (filter === 'WAIT') return n.type === 'WAIT_REQUEST' || n.type === 'WAIT_RESPONSE';
    if (filter === 'SYSTEM') return n.type === 'SYSTEM' || n.type === 'PASSWORD_RESET' || n.type === 'TRIP_STATUS';
    return true;
  });

  const iconForType = (type: string) => {
    if (type === 'WAIT_REQUEST' || type === 'WAIT_RESPONSE') return <Clock className="h-4 w-4 text-[#7C3AED]" />;
    if (type === 'TRIP_STATUS') return <Radio className="h-4 w-4 text-emerald-600" />;
    if (type === 'PASSWORD_RESET') return <AlertTriangle className="h-4 w-4 text-amber-600" />;
    return <Info className="h-4 w-4 text-[#4C1D95]" />;
  };

  return (
    <AppShell
      title="Alerts & Notifications"
      subtitle={unreadCount > 0 ? `${unreadCount} unread update${unreadCount === 1 ? '' : 's'}` : 'You are all caught up'}
      actions={
        unreadCount > 0 ? (
          <Button
            variant="secondary"
            size="sm"
            icon={<CheckCheck className="h-3.5 w-3.5" />}
            onClick={() => void markAllRead()}
          >
            <span className="hidden sm:inline">Mark all read</span>
          </Button>
        ) : undefined
      }
    >
      {/* Filter chips */}
      <div className="no-scrollbar mb-4 flex items-center gap-2 overflow-x-auto pb-1">
        {(
          [
            ['ALL', 'All Alerts'],
            ['UNREAD', `Unread (${unreadCount})`],
            ['WAIT', 'Wait Requests'],
            ['SYSTEM', 'Trips & System'],
          ] as Array<[FilterKey, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            className={`shrink-0 cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-bold transition-all ${
              filter === key
                ? 'border-[#7C3AED] bg-[#7C3AED] text-white shadow-sm shadow-[#7C3AED]/25'
                : 'border-[#E6E1F5] bg-white text-[#475569] hover:border-[#C4B5FD] hover:bg-[#F3EEFF]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-5 w-5" />}
          title="No alerts to show"
          description={
            filter === 'ALL'
              ? 'Live bus arrival updates, missed-bus alerts, and wait request responses will appear here.'
              : 'Try switching to "All Alerts" to view your notification history.'
          }
        />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((n) => (
            <Card
              key={n.id}
              className={`cursor-pointer transition-all hover:border-[#C4B5FD] ${
                n.isRead ? 'bg-white' : 'border-[#DDD6FE] bg-[#F8F5FF]'
              }`}
              padded={false}
            >
              <button
                type="button"
                onClick={() => !n.isRead && void markRead(n.id)}
                className="flex w-full cursor-pointer items-start gap-3 p-4 text-left"
              >
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3EEFF]">
                  {iconForType(n.type)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-[#1E1B4B]">{n.title}</p>
                      {!n.isRead && <Badge tone="blue">New</Badge>}
                    </div>
                    <span className="text-[11px] font-medium text-[#64748B]">
                      {formatRelativeTime(n.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#475569]">{n.message}</p>
                </div>
              </button>
            </Card>
          ))}
        </div>
      )}
    </AppShell>
  );
}
