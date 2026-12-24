import { NavLink, useNavigate } from 'react-router-dom';
import {
  Bus,
  MapPin,
  Users,
  Route,
  LayoutDashboard,
  Radio,
  Clock,
  Settings,
  LogOut,
  Navigation,
  Menu,
  X,
  Bell,
  LocateFixed,
  Sparkles,
  User,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import type { UserRole } from '../../types';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
}

function getNavItems(role: UserRole): NavItem[] {
  if (role === 'ADMIN') {
    return [
      { to: '/admin', label: 'Overview', icon: <LayoutDashboard className="h-[18px] w-[18px]" />, end: true },
      { to: '/admin/trips', label: 'Active Trips', icon: <Radio className="h-[18px] w-[18px]" /> },
      { to: '/admin/buses', label: 'Buses', icon: <Bus className="h-[18px] w-[18px]" /> },
      { to: '/admin/routes', label: 'Routes & Map', icon: <Route className="h-[18px] w-[18px]" /> },
      { to: '/admin/stops', label: 'Bus Stops', icon: <MapPin className="h-[18px] w-[18px]" /> },
      { to: '/admin/users', label: 'Users', icon: <Users className="h-[18px] w-[18px]" /> },
      { to: '/admin/wait-requests', label: 'Wait Requests', icon: <Clock className="h-[18px] w-[18px]" /> },
      { to: '/alerts', label: 'Alerts', icon: <Bell className="h-[18px] w-[18px]" /> },
      { to: '/profile', label: 'Profile & Settings', icon: <Settings className="h-[18px] w-[18px]" /> },
    ];
  }
  if (role === 'DRIVER') {
    return [
      { to: '/driver', label: 'Trip Console', icon: <Navigation className="h-[18px] w-[18px]" />, end: true },
      { to: '/alerts', label: 'Alerts', icon: <Bell className="h-[18px] w-[18px]" /> },
      { to: '/profile', label: 'Profile & Settings', icon: <Settings className="h-[18px] w-[18px]" /> },
    ];
  }
  if (role === 'TEACHER') {
    return [
      { to: '/teacher', label: 'Live Tracker', icon: <MapPin className="h-[18px] w-[18px]" />, end: true },
      { to: '/alerts', label: 'Alerts', icon: <Bell className="h-[18px] w-[18px]" /> },
      { to: '/profile', label: 'Profile & Settings', icon: <Settings className="h-[18px] w-[18px]" /> },
    ];
  }
  return [
    { to: '/student', label: 'Track Bus', icon: <MapPin className="h-[18px] w-[18px]" />, end: true },
    { to: '/alerts', label: 'Alerts', icon: <Bell className="h-[18px] w-[18px]" /> },
    { to: '/profile', label: 'Profile & Settings', icon: <Settings className="h-[18px] w-[18px]" /> },
  ];
}

export function AppShell({
  title,
  subtitle,
  actions,
  centerPillText,
  onLocationClick,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  centerPillText?: string;
  onLocationClick?: () => void;
  children: ReactNode;
}) {
  const { user, logout } = useAuth();
  const { connected } = useSocket();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);

  if (!user) return <>{children}</>;

  const navItems = getNavItems(user.role);
  const homePath = navItems[0]?.to ?? '/';
  const initials = user.displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const handleDockLocation = () => {
    if (onLocationClick) {
      onLocationClick();
    } else {
      navigate(homePath);
    }
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#FAFAFE] text-[#1E1B4B]">
      {/* Minimal Frosted Top Navbar (Location, Alerts & Profile moved into floating bottom pill dock) */}
      <header className="glass-bar sticky top-0 z-40 border-b">
        <div className="mx-auto flex h-[60px] w-full max-w-[1680px] items-center justify-between gap-2 px-3 sm:h-[68px] sm:gap-3 sm:px-5 lg:px-8">
          {/* Left: Menu + Brand Wordmark */}
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              onClick={() => setDrawerOpen(true)}
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[#4C1D95] transition-colors hover:bg-[#F3EEFF]"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              onClick={() => navigate(homePath)}
              className="flex min-w-0 cursor-pointer items-center gap-2.5 text-left"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#8B5CF6] to-[#6D28D9] text-white shadow-[0_6px_16px_-4px_rgba(124,58,237,0.5)] sm:h-10 sm:w-10">
                <Bus className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-[16px] font-extrabold leading-none tracking-tight text-[#1E1B4B] sm:text-[17px]">
                    campusride
                  </span>
                  <span className="hidden rounded-md bg-[#F3EEFF] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#7C3AED] ring-1 ring-[#DDD6FE] sm:inline-block">
                    Smart
                  </span>
                </div>
                <p className="mt-0.5 hidden truncate text-[10px] font-medium text-[#64748B] sm:block">
                  St. Joseph's College of Engineering
                </p>
              </div>
            </button>
          </div>

          {/* Right: Contextual Actions + Subtle Live Role Chip */}
          <div className="flex items-center gap-2">
            {actions}
            <div className="hidden items-center gap-1.5 rounded-full border border-[#E6E1F5] bg-white/80 px-3 py-1.5 text-xs font-semibold text-[#4C1D95] sm:flex">
              <Sparkles className="h-3.5 w-3.5 text-[#7C3AED]" />
              <span>{user.role === 'ADMIN' ? 'Admin' : user.role === 'DRIVER' ? 'Driver' : user.role === 'TEACHER' ? 'Faculty' : 'Student'}</span>
              <span
                className={`ml-0.5 h-2 w-2 rounded-full ${connected ? 'bg-emerald-500' : 'bg-amber-400'}`}
                title={connected ? 'Live Sync active' : 'Reconnecting'}
              />
            </div>
          </div>
        </div>
      </header>

      {/* Slide-out Navigation Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-[1200] flex">
          <div
            className="fixed inset-0 bg-[#1E1038]/35 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[84vw] flex-col border-r border-[#ECE8F6] bg-white/95 shadow-2xl backdrop-blur-xl">
            <div className="flex h-[68px] items-center justify-between border-b border-[#F0ECF8] px-5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#8B5CF6] to-[#6D28D9] text-white">
                  <Bus className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-extrabold leading-none text-[#1E1B4B]">campusride</p>
                  <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#7C3AED]">
                    {user.role} Portal
                  </p>
                </div>
              </div>
              <button
                onClick={() => setDrawerOpen(false)}
                className="cursor-pointer rounded-xl p-1.5 text-[#64748B] hover:bg-[#F3EEFF] hover:text-[#4C1D95]"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setDrawerOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                      isActive
                        ? 'bg-[#F3EEFF] font-bold text-[#7C3AED] ring-1 ring-[#DDD6FE]'
                        : 'text-[#475569] hover:bg-[#FAFAFE] hover:text-[#4C1D95]'
                    }`
                  }
                >
                  {item.icon}
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </nav>

            <div className="border-t border-[#F0ECF8] p-4">
              <div className="mb-3 flex items-center gap-2.5 rounded-2xl bg-[#FCFBFF] p-2.5 ring-1 ring-[#ECE8F6]">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#4C1D95] text-xs font-bold text-white">
                  {initials}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-[#1E1B4B]">{user.displayName}</p>
                  <p className="truncate text-[10px] font-medium text-[#64748B]">
                    {user.role === 'STUDENT'
                      ? String(user.profile.registrationNumber ?? 'Student')
                      : user.role === 'TEACHER'
                        ? String(user.profile.teacherCode ?? 'Teacher')
                        : user.role === 'DRIVER'
                          ? `Bus ${String(user.profile.busNumber ?? 'Unassigned')}`
                          : String(user.profile.username ?? 'Admin')}
                  </p>
                </div>
              </div>
              <button
                onClick={handleLogout}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#ECE8F6] bg-white px-3 py-2 text-xs font-semibold text-[#475569] transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="safe-main-pad mx-auto w-full max-w-[1680px] flex-1 px-3 pt-3 sm:px-5 sm:pt-5 lg:px-8">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2 sm:mb-4">
          <div className="min-w-0">
            <h1 className="truncate text-lg font-extrabold tracking-tight text-[#1E1B4B] sm:text-xl lg:text-2xl">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-0.5 line-clamp-2 text-xs text-[#64748B] sm:truncate sm:text-sm">{subtitle}</p>
            )}
          </div>
        </div>
        {children}
      </main>

      {/* Floating Frosted Glass Bottom Pill Dock: HOME · LOCATION · ALERTS · PROFILE */}
      <div className="safe-bottom-dock pointer-events-none fixed left-0 right-0 z-40 flex justify-center px-3">
        <nav className="glass-dock no-scrollbar pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-full px-2.5 py-1.5 sm:gap-2 sm:px-3">
          {/* HOME */}
          <NavLink
            to={homePath}
            end
            className={({ isActive }) =>
              `group flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-full px-2.5 py-1 transition-all sm:px-3.5 ${
                isActive ? 'text-[#7C3AED]' : 'text-[#64748B] hover:text-[#4C1D95]'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition-all sm:h-10 sm:w-10 ${
                    isActive
                      ? 'bg-gradient-to-br from-[#8B5CF6] to-[#6D28D9] text-white shadow-[0_6px_16px_-2px_rgba(124,58,237,0.45)]'
                      : 'bg-[#F7F5FC] text-[#64748B] group-hover:bg-[#F3EEFF] group-hover:text-[#7C3AED]'
                  }`}
                >
                  <MapPin className="h-[18px] w-[18px]" />
                </span>
                <span className="text-[8px] font-extrabold uppercase tracking-wider sm:text-[9px]">
                  Home
                </span>
              </>
            )}
          </NavLink>

          {/* LOCATION (Current Location) */}
          <button
            type="button"
            onClick={handleDockLocation}
            title={centerPillText ? `Current stop: ${centerPillText}` : 'Detect current location'}
            className="group flex shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full px-2.5 py-1 text-[#64748B] transition-all hover:text-[#4C1D95] sm:px-3.5"
          >
            <span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-[#F7F5FC] text-[#64748B] transition-all group-hover:bg-emerald-50 group-hover:text-emerald-600 sm:h-10 sm:w-10">
              <LocateFixed className="h-[18px] w-[18px]" />
              <span className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white" />
            </span>
            <span className="max-w-[64px] truncate text-[8px] font-extrabold uppercase tracking-wider sm:text-[9px]">
              Location
            </span>
          </button>

          {/* ALERTS (Notifications -> dedicated /alerts page) */}
          <NavLink
            to="/alerts"
            className={({ isActive }) =>
              `group flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-full px-2.5 py-1 transition-all sm:px-3.5 ${
                isActive ? 'text-[#7C3AED]' : 'text-[#64748B] hover:text-[#4C1D95]'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={`relative flex h-9 w-9 items-center justify-center rounded-full transition-all sm:h-10 sm:w-10 ${
                    isActive
                      ? 'bg-gradient-to-br from-[#8B5CF6] to-[#6D28D9] text-white shadow-[0_6px_16px_-2px_rgba(124,58,237,0.45)]'
                      : 'bg-[#F7F5FC] text-[#64748B] group-hover:bg-[#F3EEFF] group-hover:text-[#7C3AED]'
                  }`}
                >
                  <Bell className="h-[18px] w-[18px]" />
                  {!isActive && (
                    <span
                      className={`absolute right-0.5 top-0.5 h-2 w-2 rounded-full ring-2 ring-white ${
                        connected ? 'bg-[#7C3AED]' : 'bg-amber-400'
                      }`}
                    />
                  )}
                </span>
                <span className="text-[8px] font-extrabold uppercase tracking-wider sm:text-[9px]">
                  Alerts
                </span>
              </>
            )}
          </NavLink>

          {/* PROFILE (dedicated /profile page) */}
          <NavLink
            to="/profile"
            className={({ isActive }) =>
              `group flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-full px-2.5 py-1 transition-all sm:px-3.5 ${
                isActive ? 'text-[#7C3AED]' : 'text-[#64748B] hover:text-[#4C1D95]'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition-all sm:h-10 sm:w-10 ${
                    isActive
                      ? 'bg-gradient-to-br from-[#8B5CF6] to-[#6D28D9] text-white shadow-[0_6px_16px_-2px_rgba(124,58,237,0.45)]'
                      : 'bg-[#F7F5FC] text-[#64748B] group-hover:bg-[#F3EEFF] group-hover:text-[#7C3AED]'
                  }`}
                >
                  <User className="h-[18px] w-[18px]" />
                </span>
                <span className="text-[8px] font-extrabold uppercase tracking-wider sm:text-[9px]">
                  Profile
                </span>
              </>
            )}
          </NavLink>
        </nav>
      </div>
    </div>
  );
}
