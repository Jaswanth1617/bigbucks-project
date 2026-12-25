import { useEffect, useState, type FormEvent } from 'react';
import { KeyRound, ShieldCheck, User, Map, LogOut } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Badge } from '../components/ui/Badge';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest, ApiError } from '../lib/api';
import { getActiveMapProviderLabel } from '../components/map/MapProvider';

export function ProfileSettingsPage() {
  const { user, refreshUser, logout } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState(user?.email ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  const [routingLabel, setRoutingLabel] = useState('');

  useEffect(() => {
    void apiRequest<{ routing: { label: string } }>('/transit/config')
      .then((res) => setRoutingLabel(res.routing.label))
      .catch(() => {});
  }, []);

  const saveContact = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiRequest('/profile', {
        method: 'PATCH',
        body: JSON.stringify({ email: email || null, phone: phone || null }),
      });
      await refreshUser();
      notify('success', 'Profile updated');
    } catch (err) {
      notify('error', 'Update failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSavingProfile(false);
    }
  };

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    setChangingPw(true);
    try {
      await apiRequest('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      await refreshUser();
      notify('success', 'Password changed successfully');
    } catch (err) {
      notify('error', 'Password change failed', err instanceof ApiError ? err.message : undefined);
    } finally {
      setChangingPw(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <AppShell title="Profile & Settings" subtitle="Manage your account details, password, and map preferences">
      {user?.mustChangePassword && (
        <div className="mb-5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs font-semibold text-amber-900">
          Your account is using a temporary password issued by the administrator. Please update your password below.
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-6">
          <Card>
            <div className="mb-4 flex items-center gap-2">
              <User className="h-4 w-4 text-[#0D3B2E]" />
              <h2 className="text-sm font-bold text-[#0C211B]">Account Information</h2>
            </div>
            <div className="mb-4 grid grid-cols-2 gap-3 rounded-xl bg-[#F4F7F5] p-3.5 text-xs">
              <div>
                <p className="text-[10px] font-semibold uppercase text-[#64748B]">Name</p>
                <p className="mt-0.5 font-bold text-[#0C211B]">{user?.displayName}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase text-[#64748B]">Role</p>
                <Badge tone="blue" className="mt-0.5">{user?.role}</Badge>
              </div>
            </div>
            <form onSubmit={saveContact} className="space-y-3">
              <Input label="Email address" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <Input label="Phone number" value={phone} onChange={(e) => setPhone(e.target.value)} />
              <Button type="submit" loading={savingProfile}>Save contact details</Button>
            </form>
          </Card>

          <Card>
            <div className="mb-3 flex items-center gap-2">
              <Map className="h-4 w-4 text-[#0D3B2E]" />
              <h2 className="text-sm font-bold text-[#0C211B]">Map & Routing Providers</h2>
            </div>
            <div className="space-y-2 text-xs text-[#475569]">
              <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F4F7F5] px-3 py-2.5">
                <span className="font-medium">Interactive Map</span>
                <span className="text-right font-semibold text-[#0D3B2E]">{getActiveMapProviderLabel()}</span>
              </div>
              <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F4F7F5] px-3 py-2.5">
                <span className="font-medium">ETA Routing Service</span>
                <span className="text-right font-semibold text-[#0D3B2E]">{routingLabel || 'Configured via backend'}</span>
              </div>
              <div className="flex items-start gap-2 pt-2 text-[11px] text-[#64748B]">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0D3B2E]" />
                <span>API keys remain strictly in environment variables and are never hardcoded in source files.</span>
              </div>
            </div>
          </Card>
        </div>

        <div className="space-y-5 lg:col-span-6">
          <Card>
            <div className="mb-4 flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#0D3B2E]" />
              <h2 className="text-sm font-bold text-[#0C211B]">Change Password</h2>
            </div>
            <form onSubmit={changePassword} className="space-y-3">
              <Input
                label="Current Password"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
              <Input
                label="New Password"
                type="password"
                placeholder="At least 8 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
              <Button type="submit" loading={changingPw}>Update password</Button>
            </form>
          </Card>

          <Card>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-[#0C211B]">Session</p>
                <p className="text-xs text-[#64748B]">Sign out from this device securely.</p>
              </div>
              <Button
                variant="outline"
                icon={<LogOut className="h-4 w-4" />}
                onClick={() => void handleLogout()}
              >
                Sign out
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
