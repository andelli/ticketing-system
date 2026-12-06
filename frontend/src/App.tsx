import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/lib/auth';
import { LandingPage } from '@/pages/Landing';
import { WorkspacePage } from '@/pages/Workspace';
import { TicketsPage } from '@/pages/Tickets';
import { OverviewPage } from '@/pages/Overview';
import { DashboardPage } from '@/pages/Dashboard';
import { SettingsPage } from '@/pages/Settings';

function Splash() {
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-3 bg-background text-sm text-muted-foreground">
      <Loader2 className="h-6 w-6 animate-spin text-primary" />
      Loading session…
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Splash />;
  if (!user) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function RequireManager({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Splash />;
  if (!user) return <Navigate to="/" replace />;
  if (user.role !== 'MANAGER') return <Navigate to="/overview" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route path="/overview" element={<OverviewPage />} />
        <Route path="/workspace" element={<WorkspacePage />} />
        <Route path="/tickets" element={<TicketsPage />} />
        <Route path="/dashboard" element={<RequireManager><DashboardPage /></RequireManager>} />
        <Route path="/settings" element={<RequireManager><SettingsPage /></RequireManager>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
