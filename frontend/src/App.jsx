import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import ProtectedRoute from './components/auth/ProtectedRoute.jsx';
import ToastRegion from './components/common/ToastRegion.jsx';

import LandingPage from './pages/LandingPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import ResetPasswordPage from './pages/ResetPasswordPage.jsx';
import CreateWorkspacePage from './pages/CreateWorkspacePage.jsx';
import JoinWorkspacePage from './pages/JoinWorkspacePage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import FilesPage from './pages/FilesPage.jsx';
import VersionsPage from './pages/VersionsPage.jsx';
import SharedLinksPage from './pages/SharedLinksPage.jsx';
import ActivityLogsPage from './pages/ActivityLogsPage.jsx';
import MembersPage from './pages/MembersPage.jsx';
import StorageUsagePage from './pages/StorageUsagePage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import SharePublicPage from './pages/SharePublicPage.jsx';

function NotFoundPage() {
  return (
    <main className="auth-shell">
      <div className="glass-card auth-card" style={{ textAlign: 'center' }}>
        <span className="badge badge-rose" style={{ marginBottom: '0.85rem' }}>
          404 · Not Found
        </span>
        <h1 style={{ fontSize: '1.6rem', fontWeight: 800, marginBottom: '0.5rem' }}>
          Page not found
        </h1>
        <p style={{ color: 'var(--text-muted)', marginBottom: '1.5rem' }}>
          The CampusDrive route you requested does not exist.
        </p>
        <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <Link to="/" className="btn btn-secondary">
            Home
          </Link>
          <Link to="/dashboard" className="btn btn-primary">
            Go to Dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <ToastRegion />
          <Routes>
            {/* Public Routes */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/share/:token" element={<SharePublicPage />} />
            <Route path="/s/:token" element={<SharePublicPage />} />

            {/* Authenticated Onboarding (no active tenant required yet) */}
            <Route
              path="/workspaces/new"
              element={
                <ProtectedRoute requireTenant={false}>
                  <CreateWorkspacePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/workspaces/join"
              element={
                <ProtectedRoute requireTenant={false}>
                  <JoinWorkspacePage />
                </ProtectedRoute>
              }
            />

            {/* Tenant-Scoped Vault Routes */}
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute requireTenant>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/files"
              element={
                <ProtectedRoute requireTenant>
                  <FilesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/versions"
              element={
                <ProtectedRoute requireTenant>
                  <VersionsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/files/:fileId/versions"
              element={
                <ProtectedRoute requireTenant>
                  <VersionsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/shares"
              element={
                <ProtectedRoute requireTenant>
                  <SharedLinksPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/activity"
              element={
                <ProtectedRoute requireTenant>
                  <ActivityLogsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/members"
              element={
                <ProtectedRoute requireTenant>
                  <MembersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/usage"
              element={
                <ProtectedRoute requireTenant>
                  <StorageUsagePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedRoute requireTenant>
                  <SettingsPage />
                </ProtectedRoute>
              }
            />

            {/* Fallback */}
            <Route path="/404" element={<NotFoundPage />} />
            <Route path="*" element={<Navigate to="/404" replace />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
