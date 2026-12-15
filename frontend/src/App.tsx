import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { I18nProvider, useI18n } from './context/I18nContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { ApiKeysPage } from './pages/ApiKeysPage';
import { RequestsPage } from './pages/RequestsPage';
import { UsageLogsPage } from './pages/UsageLogsPage';
import { UsersPage } from './pages/UsersPage';
import { ServicesPage } from './pages/ServicesPage';
import { SecurityPage } from './pages/SecurityPage';
import { GuidePage } from './pages/GuidePage';

const FullPageLoader: React.FC = () => {
  const { t } = useI18n();
  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50">
      <div className="flex items-center gap-2.5 text-xs font-medium text-zinc-500">
        <div className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-300 border-t-indigo-600" />
        {t('app.loading')}
      </div>
    </div>
  );
};

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

const ManagerRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isManagerOrAdmin, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  if (!isManagerOrAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
};

const PublicOnlyRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  if (user) return <Navigate to="/" replace />;
  return <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <I18nProvider>
      <AuthProvider>
        <BrowserRouter>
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
              path="/"
              element={
                <ProtectedRoute>
                  <Layout />
                </ProtectedRoute>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="keys" element={<ApiKeysPage />} />
              <Route path="services" element={<ServicesPage />} />
              <Route path="requests" element={<RequestsPage />} />
              <Route path="logs" element={<UsageLogsPage />} />
              <Route path="guide" element={<GuidePage />} />
              <Route
                path="security"
                element={
                  <ManagerRoute>
                    <SecurityPage />
                  </ManagerRoute>
                }
              />
              <Route
                path="users"
                element={
                  <ManagerRoute>
                    <UsersPage />
                  </ManagerRoute>
                }
              />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </I18nProvider>
  );
};

export default App;
