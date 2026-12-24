import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth, homePathForRole } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import { ToastProvider } from './context/ToastContext';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { LoginPage } from './pages/LoginPage';
import { StudentDashboard } from './pages/student/StudentDashboard';
import { TeacherDashboard } from './pages/teacher/TeacherDashboard';
import { DriverDashboard } from './pages/driver/DriverDashboard';
import { AdminOverviewPage } from './pages/admin/AdminOverviewPage';
import { BusManagementPage } from './pages/admin/BusManagementPage';
import { RouteManagementPage } from './pages/admin/RouteManagementPage';
import { StopManagementPage } from './pages/admin/StopManagementPage';
import { UserManagementPage } from './pages/admin/UserManagementPage';
import { ActiveTripsPage } from './pages/admin/ActiveTripsPage';
import { WaitRequestsPage } from './pages/admin/WaitRequestsPage';
import { ProfileSettingsPage } from './pages/ProfileSettingsPage';
import { AlertsPage } from './pages/AlertsPage';

function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={homePathForRole(user.role)} replace />;
}

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <SocketProvider>
            <Routes>
              <Route path="/" element={<RootRedirect />} />
              <Route path="/login" element={<LoginPage />} />

              {/* Student */}
              <Route
                path="/student"
                element={
                  <ProtectedRoute allowedRoles={['STUDENT']}>
                    <StudentDashboard mode="STUDENT" />
                  </ProtectedRoute>
                }
              />

              {/* Teacher */}
              <Route
                path="/teacher"
                element={
                  <ProtectedRoute allowedRoles={['TEACHER']}>
                    <TeacherDashboard />
                  </ProtectedRoute>
                }
              />

              {/* Driver */}
              <Route
                path="/driver"
                element={
                  <ProtectedRoute allowedRoles={['DRIVER']}>
                    <DriverDashboard />
                  </ProtectedRoute>
                }
              />

              {/* Admin */}
              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN']}>
                    <AdminOverviewPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/buses"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN']}>
                    <BusManagementPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/routes"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN']}>
                    <RouteManagementPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/stops"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN']}>
                    <StopManagementPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/users"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN']}>
                    <UserManagementPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/trips"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN']}>
                    <ActiveTripsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/wait-requests"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN']}>
                    <WaitRequestsPage />
                  </ProtectedRoute>
                }
              />

              {/* Dedicated Alerts & Notifications */}
              <Route
                path="/alerts"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN', 'DRIVER', 'STUDENT', 'TEACHER']}>
                    <AlertsPage />
                  </ProtectedRoute>
                }
              />

              {/* Dedicated Profile & Settings */}
              <Route
                path="/profile"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN', 'DRIVER', 'STUDENT', 'TEACHER']}>
                    <ProfileSettingsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/settings"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN', 'DRIVER', 'STUDENT', 'TEACHER']}>
                    <ProfileSettingsPage />
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<RootRedirect />} />
            </Routes>
          </SocketProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}

export default App;
