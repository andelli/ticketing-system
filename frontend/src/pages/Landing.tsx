import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ArrowRight, Layers, Moon, Sun } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoginForm } from '@/components/public/LoginForm';
import { IsrForm } from '@/components/public/IsrForm';
import { TrackerForm } from '@/components/public/TrackerForm';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { envLabel } from '@/lib/env';
import { useOrgName } from '@/hooks/useOrgName';

export function LandingPage() {
  const { user, loading } = useAuth();
  const orgName = useOrgName();
  const { theme, toggle: toggleTheme } = useTheme();
  const [tab, setTab] = useState('login');
  const [trackId, setTrackId] = useState('');

  if (!loading && user) {
    return <Navigate to={user.role === 'MANAGER' ? '/dashboard' : '/overview'} replace />;
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,rgba(59,130,246,0.16),transparent_60%)]" />
      <div className="pointer-events-none fixed inset-0 grid-noise opacity-40" />

      <div className="relative mx-auto flex min-h-screen max-w-6xl flex-col px-4 py-6">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/10 ring-1 ring-primary/20">
              <Layers className="h-4.5 w-4.5 text-primary" />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-semibold tracking-tight">{orgName}</div>
              <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">NOC · Tier-2 / Tier-3 Engineering</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Badge variant="outline" className="hidden font-mono text-[10px] uppercase sm:inline-flex">
              internal platform
            </Badge>
            <Button variant="ghost" size="icon" onClick={toggleTheme} title="Toggle theme" aria-label="Toggle theme">
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
          </div>
        </header>

        <div className="grid flex-1 items-center gap-10 py-10 lg:grid-cols-2 lg:gap-14">
          <div className="space-y-3">
            <h1 className="text-balance text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
              {orgName}
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
              Internal Tier-2/Tier-3 ticketing for incidents, ISRs, CRQs, and activities.
            </p>
          </div>

          <Card className="border-border bg-card shadow-large">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Portal Access</CardTitle>
              <CardDescription>Sign in as NOC staff, submit an ISR, or track your ticket.</CardDescription>
            </CardHeader>
            <CardContent>
              <Tabs value={tab} onValueChange={setTab}>
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger value="login">Staff Login</TabsTrigger>
                  <TabsTrigger value="isr">Request ISR</TabsTrigger>
                  <TabsTrigger value="track">Track Ticket</TabsTrigger>
                </TabsList>
                <TabsContent value="login" className="pt-3">
                  <LoginForm />
                </TabsContent>
                <TabsContent value="isr" className="pt-3">
                  <IsrForm
                    onTrack={(ticketId) => {
                      setTrackId(ticketId);
                      setTab('track');
                    }}
                  />
                </TabsContent>
                <TabsContent value="track" className="pt-3">
                  <TrackerForm initialTicketId={trackId} />
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-[11px] text-muted-foreground">
          <span>© {new Date().getFullYear()} {orgName} · Internal use only</span>
          <div className="flex items-center gap-4">
            <Link to="/workspace" className="inline-flex items-center gap-1 hover:text-foreground">
              Workspace <ArrowRight className="h-3 w-3" />
            </Link>
            <span className="font-mono">v1.0 · {envLabel ?? 'production'}</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
