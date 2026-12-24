import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bus,
  GraduationCap,
  BookOpen,
  ShieldCheck,
  Navigation,
  Eye,
  EyeOff,
  Clock,
  MapPin,
  Radio,
  KeyRound,
} from 'lucide-react';
import { useAuth, homePathForRole } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest, ApiError } from '../lib/api';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import type { UserRole } from '../types';

const ROLE_OPTIONS: Array<{
  role: UserRole;
  label: string;
  desc: string;
  icon: typeof GraduationCap;
}> = [
  { role: 'STUDENT', label: 'Student', desc: 'Track buses & wait requests', icon: GraduationCap },
  { role: 'TEACHER', label: 'Teacher', desc: 'Live routes & ETAs', icon: BookOpen },
  { role: 'DRIVER', label: 'Driver', desc: 'Share live trip GPS', icon: Navigation },
  { role: 'ADMIN', label: 'Admin', desc: 'Manage fleet & routes', icon: ShieldCheck },
];

export function LoginPage() {
  const { login } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [role, setRole] = useState<UserRole>('STUDENT');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Role-specific fields
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [studentName, setStudentName] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [busNumber, setBusNumber] = useState('');
  const [busName, setBusName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  // Password reset modal
  const [resetOpen, setResetOpen] = useState(false);
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetMsg, setResetMsg] = useState('');
  const [resetLoading, setResetLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login({
        role,
        registrationNumber,
        studentName,
        teacherId,
        teacherName,
        busNumber,
        busName,
        username,
        password,
      });
      notify('success', `Welcome back, ${user.displayName}`);
      navigate(homePathForRole(user.role), { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (targetRole: UserRole) => {
    setRole(targetRole);
    setError('');
    if (targetRole === 'STUDENT') {
      setRegistrationNumber('REG2026001');
      setStudentName('Ananya Krishnan');
      setPassword('Student@1234');
    } else if (targetRole === 'TEACHER') {
      setTeacherId('TCH101');
      setTeacherName('Dr. Rajeshwari Venkat');
      setPassword('Teacher@1234');
    } else if (targetRole === 'DRIVER') {
      setBusNumber('TN01');
      setBusName('OMR Express A');
      setPassword('Driver@1234');
    } else {
      setUsername('admin');
      setPassword('Admin@1234');
    }
  };

  const handleRequestReset = async (e: FormEvent) => {
    e.preventDefault();
    setResetLoading(true);
    setResetMsg('');
    try {
      const res = await apiRequest<{ message: string; devResetToken?: string }>('/auth/request-reset', {
        method: 'POST',
        body: JSON.stringify({ role, identifier: resetIdentifier }),
      });
      setResetMsg(
        res.devResetToken
          ? `${res.message} Dev token: ${res.devResetToken}`
          : res.message,
      );
      if (res.devResetToken) {
        setResetToken(res.devResetToken);
        setResetStep('confirm');
      }
    } catch (err) {
      setResetMsg(err instanceof ApiError ? err.message : 'Failed to request reset.');
    } finally {
      setResetLoading(false);
    }
  };

  const handleConfirmReset = async (e: FormEvent) => {
    e.preventDefault();
    setResetLoading(true);
    setResetMsg('');
    try {
      const res = await apiRequest<{ message: string }>('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token: resetToken, newPassword }),
      });
      notify('success', 'Password reset', res.message);
      setResetOpen(false);
      setResetStep('request');
      setResetToken('');
      setNewPassword('');
    } catch (err) {
      setResetMsg(err instanceof ApiError ? err.message : 'Failed to reset password.');
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div className="grid min-h-[100dvh] bg-[#FAFAFE] lg:grid-cols-12">
      {/* Left Brand / Operational Summary Column */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#2E1065] via-[#4C1D95] to-[#6D28D9] p-10 text-white lg:col-span-5 lg:flex xl:p-12">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 text-white shadow-lg shadow-black/15 ring-1 ring-white/25 backdrop-blur-sm">
            <Bus className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <p className="text-xl font-extrabold tracking-tight">campusride</p>
              <span className="rounded-md bg-white/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                Smart
              </span>
            </div>
            <p className="text-[11px] font-medium text-violet-200">St. Joseph's College of Engineering</p>
          </div>
        </div>

        <div className="my-12 space-y-6">
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight xl:text-4xl">
            Real-time campus transit, built so you never miss the first bus.
          </h1>
          <p className="max-w-md text-sm leading-relaxed text-violet-100/90">
            Live GPS tracking, road-based ETA prioritization across multiple buses on the same route, automatic next-bus promotion, and targeted one-minute student wait requests.
          </p>

          <div className="space-y-3 pt-2">
            <div className="glass-dark-tile flex items-center gap-3 rounded-2xl px-4 py-3">
              <Radio className="h-4 w-4 shrink-0 text-[#C4B5FD]" />
              <div>
                <p className="text-xs font-semibold">Live GPS via Socket.IO</p>
                <p className="text-[11px] text-violet-200">Instant position updates from active trips only</p>
              </div>
            </div>
            <div className="glass-dark-tile flex items-center gap-3 rounded-2xl px-4 py-3">
              <MapPin className="h-4 w-4 shrink-0 text-[#C4B5FD]" />
              <div>
                <p className="text-xs font-semibold">First-Arriving Bus Ranking</p>
                <p className="text-[11px] text-violet-200">Sorted by road ETA and route direction, never straight-line distance</p>
              </div>
            </div>
            <div className="glass-dark-tile flex items-center gap-3 rounded-2xl px-4 py-3">
              <Clock className="h-4 w-4 shrink-0 text-[#C4B5FD]" />
              <div>
                <p className="text-xs font-semibold">Targeted 1-Minute Wait Requests</p>
                <p className="text-[11px] text-violet-200">Sent strictly to the driver approaching your stop</p>
              </div>
            </div>
          </div>
        </div>

        <p className="text-[11px] text-violet-200/75">
          Secure role-based access · Password hashing · HTTPS ready
        </p>
      </div>

      {/* Right Login Card Column */}
      <div className="flex flex-col items-center justify-center p-4 sm:p-8 lg:col-span-7">
        <div className="mb-6 flex items-center gap-3 lg:hidden">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-[#8B5CF6] to-[#6D28D9] text-white shadow-md shadow-[#7C3AED]/30">
            <Bus className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <p className="text-base font-extrabold text-[#1E1B4B]">campusride</p>
              <span className="rounded bg-[#F3EEFF] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#7C3AED]">Smart</span>
            </div>
            <p className="text-[11px] text-[#64748B]">St. Joseph's College of Engineering</p>
          </div>
        </div>

        <div className="w-full max-w-lg rounded-3xl border border-[#ECE8F6] bg-white p-6 shadow-[0_14px_40px_-16px_rgba(109,40,217,0.16)] sm:p-8">
          <div className="mb-6">
            <h2 className="text-xl font-bold tracking-tight text-[#1E1B4B]">Sign in to your account</h2>
            <p className="mt-1 text-xs text-[#64748B]">
              Select your role below and enter your authorised credentials.
            </p>
          </div>

          {/* Role selector */}
          <div className="mb-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {ROLE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = role === opt.role;
              return (
                <button
                  key={opt.role}
                  type="button"
                  onClick={() => {
                    setRole(opt.role);
                    setError('');
                  }}
                  className={`flex cursor-pointer flex-col items-center rounded-2xl border px-2 py-3 text-center transition-all ${
                    active
                      ? 'border-[#7C3AED] bg-[#F3EEFF] text-[#7C3AED] shadow-sm'
                      : 'border-[#ECE8F6] bg-white text-[#475569] hover:border-[#C4B5FD] hover:bg-[#FCFBFF]'
                  }`}
                >
                  <Icon className={`mb-1.5 h-5 w-5 ${active ? 'text-[#7C3AED]' : 'text-[#64748B]'}`} />
                  <span className="text-xs font-bold">{opt.label}</span>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {role === 'STUDENT' && (
              <>
                <Input
                  id="regNo"
                  label="Registration Number"
                  placeholder="e.g. REG2026001"
                  value={registrationNumber}
                  onChange={(e) => setRegistrationNumber(e.target.value)}
                  required
                />
                <Input
                  id="studentName"
                  label="Student Name"
                  placeholder="Full name as registered by admin"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  required
                />
              </>
            )}

            {role === 'TEACHER' && (
              <>
                <Input
                  id="teacherId"
                  label="Teacher ID"
                  placeholder="e.g. TCH101"
                  value={teacherId}
                  onChange={(e) => setTeacherId(e.target.value)}
                  required
                />
                <Input
                  id="teacherName"
                  label="Teacher Name"
                  placeholder="Full name as registered by admin"
                  value={teacherName}
                  onChange={(e) => setTeacherName(e.target.value)}
                  required
                />
              </>
            )}

            {role === 'DRIVER' && (
              <>
                <Input
                  id="busNumber"
                  label="Bus Number"
                  placeholder="e.g. TN01"
                  value={busNumber}
                  onChange={(e) => setBusNumber(e.target.value)}
                  required
                />
                <Input
                  id="busName"
                  label="Bus Name"
                  placeholder="e.g. OMR Express A"
                  value={busName}
                  onChange={(e) => setBusName(e.target.value)}
                  required
                />
              </>
            )}

            {role === 'ADMIN' && (
              <Input
                id="username"
                label="Admin Username"
                placeholder="Enter admin username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            )}

            <div className="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                label={role === 'DRIVER' ? 'Driver Password' : 'Password'}
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pr-10"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                className="absolute right-3 top-[33px] text-[#64748B] hover:text-[#4C1D95]"
                aria-label="Toggle password visibility"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => {
                  setResetOpen(true);
                  setResetStep('request');
                  setResetMsg('');
                }}
                className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[#7C3AED] hover:underline"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Forgot password?
              </button>
              <span className="text-[#64748B]">Protected by role auth</span>
            </div>

            <Button type="submit" size="lg" className="w-full" loading={submitting}>
              Sign in as {ROLE_OPTIONS.find((r) => r.role === role)?.label}
            </Button>
          </form>

          {/* Local dev quick-fill helper */}
          <div className="mt-6 border-t border-[#F0ECF8] pt-4">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              Quick-fill seeded test account
            </p>
            <div className="flex flex-wrap gap-2">
              {ROLE_OPTIONS.map((opt) => (
                <button
                  key={opt.role}
                  type="button"
                  onClick={() => fillDemo(opt.role)}
                  className="cursor-pointer rounded-lg border border-[#ECE8F6] bg-[#FAFAFE] px-2.5 py-1 text-[11px] font-semibold text-[#4C1D95] transition-colors hover:border-[#7C3AED] hover:bg-[#F3EEFF]"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Password Reset Modal */}
      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset account password"
        subtitle={`Request a password reset for a ${role.toLowerCase()} account`}
      >
        {resetStep === 'request' ? (
          <form onSubmit={handleRequestReset} className="space-y-4">
            <Input
              label={
                role === 'STUDENT'
                  ? 'Registration Number'
                  : role === 'TEACHER'
                    ? 'Teacher ID'
                    : role === 'DRIVER'
                      ? 'Bus Number'
                      : 'Admin Username'
              }
              placeholder="Enter your ID"
              value={resetIdentifier}
              onChange={(e) => setResetIdentifier(e.target.value)}
              required
            />
            {resetMsg && (
              <p className="rounded-xl bg-[#F3EEFF] p-3 text-xs text-[#4C1D95]">{resetMsg}</p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setResetOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={resetLoading}>
                Request reset
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleConfirmReset} className="space-y-4">
            <Input
              label="Reset Token"
              value={resetToken}
              onChange={(e) => setResetToken(e.target.value)}
              required
            />
            <Input
              label="New Password"
              type="password"
              placeholder="Minimum 8 characters"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
            {resetMsg && (
              <p className="break-all rounded-xl bg-[#F3EEFF] p-3 text-xs text-[#4C1D95]">{resetMsg}</p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setResetStep('request')}>
                Back
              </Button>
              <Button type="submit" loading={resetLoading}>
                Update password
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
