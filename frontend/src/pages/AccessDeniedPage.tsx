import { useNavigate } from 'react-router-dom';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { useAuth, homePathForRole } from '../context/AuthContext';
import { Button } from '../components/ui/Button';
import type { UserRole } from '../types';

export function AccessDeniedPage({ requiredRoles }: { requiredRoles?: UserRole[] }) {
  const { user } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-[#FAFAFE] p-6">
      <div className="w-full max-w-md rounded-2xl border border-[#ECE8F6] bg-white p-8 text-center shadow-[0_12px_32px_-12px_rgba(109,40,217,0.14)]">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h1 className="text-xl font-bold text-[#1E1B4B]">Access Denied</h1>
        <p className="mt-2 text-sm leading-relaxed text-[#64748B]">
          Your current account ({user?.role ?? 'Guest'}) does not have permission to view this page.
          {requiredRoles && requiredRoles.length > 0 && (
            <> Required role: <strong className="text-[#1E1B4B]">{requiredRoles.join(' / ')}</strong>.</>
          )}
        </p>
        <p className="mt-3 rounded-xl bg-[#FAFAFE] px-3 py-2 text-xs text-[#64748B]">
          All access controls are strictly enforced on both the frontend and backend APIs.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Button
            icon={<ArrowLeft className="h-4 w-4" />}
            onClick={() => navigate(user ? homePathForRole(user.role) : '/login')}
          >
            Back to my dashboard
          </Button>
        </div>
      </div>
    </div>
  );
}
