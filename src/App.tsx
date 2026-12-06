import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { LoadingState } from './components/StateViews';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { SetupFarmPage } from './pages/SetupFarmPage';
import { DashboardPage } from './pages/DashboardPage';
import { FieldsPage } from './pages/FieldsPage';
import { FieldDetailPage } from './pages/FieldDetailPage';
import { TasksPage } from './pages/TasksPage';
import { TaskDetailPage } from './pages/TaskDetailPage';
import { MoneyPage } from './pages/MoneyPage';
import { ReportsPage } from './pages/ReportsPage';
import { WorkersPage } from './pages/WorkersPage';
import { AdminPage } from './pages/AdminPage';

function ProtectedShell({
  children,
  allowNoFarm = false,
  allowMustChangePassword = false,
}: {
  children: React.ReactNode;
  allowNoFarm?: boolean;
  allowMustChangePassword?: boolean;
}) {
  const { session, profile, loading } = useAuth();

  if (loading) {
    return (
      <div className="auth-page">
        <LoadingState message="Opening FarmWise..." />
      </div>
    );
  }

  if (!session || !profile) {
    return <Navigate to="/login" replace />;
  }

  if (profile.must_change_password && !allowMustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }

  if (profile.role === 'owner' && !profile.farm_id && !allowNoFarm) {
    return <Navigate to="/setup" replace />;
  }

  return <Layout>{children}</Layout>;
}

function PublicOnlyRoute({ children }: { children: React.ReactNode }) {
  const { session, profile, loading } = useAuth();
  if (loading) {
    return (
      <div className="auth-page">
        <LoadingState message="Opening FarmWise..." />
      </div>
    );
  }
  if (session && profile) {
    if (profile.must_change_password) return <Navigate to="/change-password" replace />;
    if (profile.role === 'admin') return <Navigate to="/admin" replace />;
    if (profile.role === 'owner' && !profile.farm_id) return <Navigate to="/setup" replace />;
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

function AppRoutes() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/register"
        element={
          <PublicOnlyRoute>
            <RegisterPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/change-password"
        element={
          <ProtectedShell allowNoFarm allowMustChangePassword>
            <ChangePasswordPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/setup"
        element={
          <ProtectedShell allowNoFarm>
            <SetupFarmPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/"
        element={
          <ProtectedShell>
            <DashboardPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/fields"
        element={
          <ProtectedShell>
            <FieldsPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/fields/:id"
        element={
          <ProtectedShell>
            <FieldDetailPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/tasks"
        element={
          <ProtectedShell>
            <TasksPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/tasks/:id"
        element={
          <ProtectedShell>
            <TaskDetailPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/money"
        element={
          <ProtectedShell>
            <MoneyPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/reports"
        element={
          <ProtectedShell>
            <ReportsPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/workers"
        element={
          <ProtectedShell>
            <WorkersPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedShell allowNoFarm>
            <AdminPage />
          </ProtectedShell>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
