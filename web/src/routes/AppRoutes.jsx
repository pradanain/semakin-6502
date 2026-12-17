import React, { Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';

import ErrorBoundaryWrapper from '../components/ErrorBoundaryWrapper';
import Loading from '../components/Loading';
import { useAuth } from '../pages/auth/useAuth';
import { ROLES, getUserRoles } from '../utils/roles';

const LoginPage = React.lazy(() => import('../pages/auth/LoginPage'));
const Dashboard = React.lazy(() => import('../pages/dashboard/Dashboard'));
const Layout = React.lazy(() => import('../pages/layout/Layout'));
const UsersPage = React.lazy(() => import('../pages/users/UsersPage'));
const TeamsPage = React.lazy(() => import('../pages/teams/TeamsPage'));
const MasterKegiatanPage = React.lazy(() => import('../pages/master/MasterKegiatanPage'));
const PenugasanPage = React.lazy(() => import('../pages/penugasan/PenugasanPage'));
const PenugasanDetailPage = React.lazy(() => import('../pages/penugasan/PenugasanDetailPage'));
const LaporanHarianPage = React.lazy(() => import('../pages/laporan/LaporanHarianPage'));
const TugasTambahanPage = React.lazy(() => import('../pages/tambahan/TugasTambahanPage'));
const TugasTambahanDetailPage = React.lazy(
  () => import('../pages/tambahan/TugasTambahanDetailPage')
);
const MonitoringPage = React.lazy(() => import('../pages/monitoring/MonitoringPage'));
const MissedReportsPage = React.lazy(() => import('../pages/monitoring/MissedReportsPage'));
const PanduanPage = React.lazy(() => import('../pages/panduan/PanduanPage'));
const ProfilePage = React.lazy(() => import('../pages/profile/ProfilePage'));
const NotFound = React.lazy(() => import('../pages/NotFound'));

function PrivateRoute({ children }) {
  const { user, isVerifying } = useAuth();
  if (isVerifying && !user) {
    return <Loading fullScreen />;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

function RoleRoute({ roles, children }) {
  const { user } = useAuth();
  const requiredRoles = Array.isArray(roles) ? roles : [];

  if (requiredRoles.length === 0) {
    return children;
  }

  const userRoles = getUserRoles(user);
  const hasRequiredRole = userRoles.some((role) => requiredRoles.includes(role));

  if (!hasRequiredRole) {
    return <Navigate to="/dashboard" replace />;
  }
  return children;
}

export default function AppRoutes() {
  const { user } = useAuth();

  return (
    <Suspense fallback={<Loading fullScreen />}>
      <ErrorBoundaryWrapper>
        <Routes>
          <Route
            path="/login"
            element={user ? <Navigate to="/dashboard" replace /> : <LoginPage />}
          />

          <Route
            path="/"
            element={
              <PrivateRoute>
                <Layout />
              </PrivateRoute>
            }
          >
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route
              path="dashboard"
              element={
                <RoleRoute roles={[ROLES.ADMIN, ROLES.KETUA, ROLES.ANGGOTA, ROLES.PIMPINAN]}>
                  <Dashboard />
                </RoleRoute>
              }
            />
            <Route path="profile" element={<ProfilePage />} />

            <Route
              path="users"
              element={
                <RoleRoute roles={[ROLES.ADMIN]}>
                  <UsersPage />
                </RoleRoute>
              }
            />
            <Route
              path="teams"
              element={
                <RoleRoute roles={[ROLES.ADMIN]}>
                  <TeamsPage />
                </RoleRoute>
              }
            />
            <Route
              path="master-kegiatan"
              element={
                <RoleRoute roles={[ROLES.ADMIN, ROLES.KETUA]}>
                  <MasterKegiatanPage />
                </RoleRoute>
              }
            />
            <Route
              path="tugas-mingguan"
              element={
                <RoleRoute roles={[ROLES.ADMIN, ROLES.KETUA, ROLES.ANGGOTA, ROLES.PIMPINAN]}>
                  <PenugasanPage />
                </RoleRoute>
              }
            />
            <Route
              path="tugas-mingguan/:id"
              element={
                <RoleRoute roles={[ROLES.ADMIN, ROLES.KETUA, ROLES.ANGGOTA, ROLES.PIMPINAN]}>
                  <PenugasanDetailPage />
                </RoleRoute>
              }
            />
            <Route
              path="laporan-harian"
              element={
                <RoleRoute roles={[ROLES.ADMIN, ROLES.KETUA, ROLES.ANGGOTA, ROLES.PIMPINAN]}>
                  <LaporanHarianPage />
                </RoleRoute>
              }
            />
            <Route
              path="monitoring"
              element={
                <RoleRoute roles={[ROLES.ADMIN, ROLES.PIMPINAN, ROLES.KETUA]}>
                  <MonitoringPage />
                </RoleRoute>
              }
            />
            <Route
              path="laporan-terlambat"
              element={
                <RoleRoute roles={[ROLES.ADMIN, ROLES.PIMPINAN, ROLES.KETUA]}>
                  <MissedReportsPage />
                </RoleRoute>
              }
            />
            <Route
              path="panduan"
              element={
                <RoleRoute roles={[ROLES.ADMIN, ROLES.KETUA, ROLES.ANGGOTA, ROLES.PIMPINAN]}>
                  <PanduanPage />
                </RoleRoute>
              }
            />
            <Route
              path="tugas-tambahan"
              element={
                <RoleRoute roles={[ROLES.ADMIN, ROLES.KETUA, ROLES.ANGGOTA, ROLES.PIMPINAN]}>
                  <TugasTambahanPage />
                </RoleRoute>
              }
            />
            <Route
              path="tugas-tambahan/:id"
              element={
                <RoleRoute roles={[ROLES.ADMIN, ROLES.KETUA, ROLES.ANGGOTA, ROLES.PIMPINAN]}>
                  <TugasTambahanDetailPage />
                </RoleRoute>
              }
            />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </ErrorBoundaryWrapper>
    </Suspense>
  );
}
