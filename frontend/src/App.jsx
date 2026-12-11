import { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';

import Login from './pages/Login';
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
import Dashboard from './pages/Dashboard';
import CallHistory from './pages/CallHistory';
import Campaign from './pages/Campaign';
import CampaignDetail from './pages/CampaignDetail';
import Report from './pages/Report';
import AdminPanel from './pages/AdminPanel';
import AdminCallHistory from './pages/AdminCallHistory';
import AdminSettingsPage from './pages/AdminSettingsPage';
import AgentFormPage from './pages/AgentFormPage';
import AgentCreateEntry from './pages/AgentCreateEntry';
import DeveloperPage from './pages/DeveloperPage';
import Wallet from './pages/Wallet';
import Workflows from './pages/Workflows';
import WorkflowBuilder from './pages/WorkflowBuilder';
import NotFound from './pages/NotFound';
import Layout from './components/Layout';

// Guards routes that require active authentication
const ProtectedRoute = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center vh-100" style={{ background: '#F9FAFB', color: '#161616' }}>
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Loading...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/" replace />;
  }

  return children;
};

// Guards routes that require admin privileges
const AdminOnlyRoute = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center vh-100" style={{ background: '#F9FAFB', color: '#161616' }}>
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Loading...</span>
        </div>
      </div>
    );
  }

  if (!user || (user.role !== 'ADMIN' && user.role !== 'SUPERADMIN')) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
};

// Guards routes that must not be accessed when authenticated (e.g. Login page)
const PublicOnlyRoute = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center vh-100" style={{ background: '#F9FAFB', color: '#161616' }}>
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Loading...</span>
        </div>
      </div>
    );
  }

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
};

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={
            <PublicOnlyRoute>
              <Login />
            </PublicOnlyRoute>
          } />
          <Route element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/call-history" element={<CallHistory />} />
            <Route path="/campaign" element={<Campaign />} />
            <Route path="/campaign/:id" element={<CampaignDetail />} />
            <Route path="/workflows" element={<Workflows />} />
            <Route path="/workflows/builder/:id" element={<WorkflowBuilder />} />
            <Route path="/report" element={<Report />} />
            <Route path="/developer" element={<DeveloperPage />} />
            <Route path="/wallet" element={
              <AdminOnlyRoute>
                <Wallet />
              </AdminOnlyRoute>
            } />
            <Route path="/profile" element={
              <Suspense fallback={
                <div className="d-flex justify-content-center align-items-center p-5">
                  <div className="spinner-border text-primary" role="status">
                    <span className="visually-hidden">Loading...</span>
                  </div>
                </div>
              }>
                <ProfilePage />
              </Suspense>
            } />
            <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="/admin/dashboard" element={
              <AdminOnlyRoute>
                <AdminPanel tab="analytics" />
              </AdminOnlyRoute>
            } />
            <Route path="/admin/users" element={
              <AdminOnlyRoute>
                <AdminPanel tab="users" />
              </AdminOnlyRoute>
            } />
            <Route path="/admin/oems" element={
              <AdminOnlyRoute>
                <AdminPanel tab="orgs" />
              </AdminOnlyRoute>
            } />
            <Route path="/admin/orgs" element={
              <AdminOnlyRoute>
                <AdminPanel tab="orgs" />
              </AdminOnlyRoute>
            } />
            <Route path="/admin/agents" element={
              <AdminOnlyRoute>
                <AdminPanel tab="agents" />
              </AdminOnlyRoute>
            } />
            <Route path="/admin/agents/create" element={
              <AdminOnlyRoute>
                <AgentCreateEntry />
              </AdminOnlyRoute>
            } />
            <Route path="/admin/agents/edit/:id" element={
              <AdminOnlyRoute>
                <AgentFormPage />
              </AdminOnlyRoute>
            } />
            <Route path="/admin/call-history" element={
              <AdminOnlyRoute>
                <AdminCallHistory />
              </AdminOnlyRoute>
            } />
            <Route path="/admin/settings" element={
              <AdminOnlyRoute>
                <AdminSettingsPage />
              </AdminOnlyRoute>
            } />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
