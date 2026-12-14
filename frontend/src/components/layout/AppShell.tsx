import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  ChevronDown,
  Command as CommandIcon,
  Inbox,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sun,
  Ticket as TicketIcon,
  X,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { CommandPalette } from '@/components/CommandPalette';
import { EmergencyDialog } from '@/components/EmergencyDialog';
import { ChangePasswordDialog } from '@/components/layout/ChangePasswordDialog';
import { useAuth } from '@/lib/auth';
import { useRealtime } from '@/hooks/useRealtime';
import { useTheme } from '@/lib/theme';
import { useOrgName } from '@/hooks/useOrgName';
import { cn } from '@/lib/utils';
import { envLabel } from '@/lib/env';

const navMain = [
  { to: '/overview', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/workspace', label: 'Workspace', icon: Inbox },
  { to: '/tickets', label: 'Ticket Archive', icon: TicketIcon },
];

const navManager = [
  { to: '/dashboard', label: 'Command Center', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
];

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function headerClock(now: Date) {
  const date = now.toLocaleDateString('en-US', { weekday: 'short', day: '2-digit', month: 'short' });
  const time = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${date} · ${time}`;
}

function NavSection({ items, onNavigate }: { items: typeof navMain; onNavigate?: () => void }) {
  return (
    <div className="space-y-1">
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              'flex min-h-[44px] items-center gap-2.5 rounded-md px-3 text-sm font-medium transition-colors',
              isActive
                ? 'bg-primary/10 text-primary ring-1 ring-primary/15'
                : 'text-body hover:bg-muted hover:text-foreground',
            )
          }
        >
          <item.icon className="h-4 w-4" />
          {item.label}
        </NavLink>
      ))}
    </div>
  );
}

function Brand() {
  const orgName = useOrgName();
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/10 ring-1 ring-primary/20">
        <LayoutGrid className="h-4 w-4 text-primary" />
      </div>
      <div className="min-w-0 leading-tight">
        <div className="flex items-center gap-1.5">
          <span className="truncate font-display text-sm font-semibold tracking-tight text-foreground">{orgName}</span>
          {envLabel && (
            <span className="rounded bg-amber-500/15 px-1 py-px font-mono text-[9px] uppercase tracking-wider text-amber-700 dark:text-amber-400">
              {envLabel}
            </span>
          )}
        </div>
        <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Ticketing · NOC</div>
      </div>
    </div>
  );
}

export function AppShell() {
  const { user, logout } = useAuth();
  const orgName = useOrgName();
  const navigate = useNavigate();
  const { theme, toggle: toggleTheme } = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const now = useClock();

  useRealtime(true);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const go = (path: string) => {
    setMobileOpen(false);
    navigate(path);
  };

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-border bg-surface md:flex">
        <div className="flex h-16 items-center border-b border-border px-4">
          <Brand />
        </div>
        <nav className="flex flex-1 flex-col gap-5 px-2 pt-3">
          <NavSection items={navMain} />
          {user?.role === 'MANAGER' && (
            <div>
              <div className="px-3 pb-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">Management</div>
              <NavSection items={navManager} />
            </div>
          )}
        </nav>
        <div className="border-t border-border px-3 py-2.5 text-[10px] text-muted-foreground">
          {orgName} · v1.0{envLabel ? ` · ${envLabel}` : ''}
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="absolute left-0 top-0 flex h-full w-72 max-w-[85vw] flex-col border-r border-border bg-card shadow-large">
            <div className="flex h-16 items-center justify-between border-b border-border px-4">
              <Brand />
              <Button variant="ghost" size="icon" onClick={() => setMobileOpen(false)} aria-label="Close menu">
                <X className="h-5 w-5" />
              </Button>
            </div>
            <nav className="flex flex-1 flex-col gap-5 overflow-y-auto px-2 pt-3 scrollbar-thin">
              <NavSection items={navMain} onNavigate={() => setMobileOpen(false)} />
              {user?.role === 'MANAGER' && (
                <div>
                  <div className="px-3 pb-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">Management</div>
                  <NavSection items={navManager} onNavigate={() => setMobileOpen(false)} />
                </div>
              )}
            </nav>
            <div className="border-t border-border p-3">
              <div className="mb-2 flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                  {user?.name?.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">{user?.name}</div>
                  <div className="truncate text-[11px] text-muted-foreground">{user?.email}</div>
                </div>
              </div>
              <Button
                variant="outline"
                className="mb-2 w-full justify-start"
                onClick={() => {
                  setMobileOpen(false);
                  setPasswordOpen(true);
                }}
              >
                <KeyRound className="h-4 w-4" /> Change password
              </Button>
              <Button
                variant="outline"
                className="w-full justify-start text-destructive hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-500/10"
                onClick={() => {
                  setMobileOpen(false);
                  logout();
                  navigate('/');
                }}
              >
                <LogOut className="h-4 w-4" /> Sign out
              </Button>
            </div>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center gap-2 border-b border-border bg-background/90 px-2 backdrop-blur sm:px-4">
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </Button>

          <button
            onClick={() => setPaletteOpen(true)}
            className="group flex h-11 min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-background px-3 text-sm text-muted-foreground transition-colors hover:border-muted-foreground/40 md:max-w-md"
          >
            <CommandIcon className="h-4 w-4 shrink-0" />
            <span className="truncate">Search tickets, Ticket ID, Service ID, Work Order…</span>
            <kbd className="ml-auto hidden rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground lg:inline">
              ⌘K
            </kbd>
          </button>

          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
            <span className="hidden font-mono text-[11px] tabular-nums text-muted-foreground lg:inline">
              {headerClock(now)}
            </span>
            <Button variant="ghost" size="icon" onClick={toggleTheme} title="Toggle theme" aria-label="Toggle theme">
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Button
              variant="outline"
              className="px-2 text-destructive hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-500/10 sm:px-4"
              onClick={() => setEmergencyOpen(true)}
              title="Emergency P1 quick-log"
            >
              <Zap className="h-4 w-4" /> <span className="hidden sm:inline">P1</span>
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex min-h-[44px] items-center gap-2 rounded-md border border-border bg-background px-2 py-1.5 text-left hover:border-muted-foreground/40 sm:px-2.5">
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">
                    {user?.name?.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="hidden leading-tight sm:block">
                    <div className="text-xs font-medium text-foreground">{user?.name}</div>
                    <div className="text-[10px] text-muted-foreground">{user?.role} · {user?.division}</div>
                  </div>
                  <ChevronDown className="hidden h-3.5 w-3.5 text-muted-foreground sm:block" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <div className="text-sm text-foreground">{user?.name}</div>
                  <div className="font-mono text-[11px] font-normal text-muted-foreground">{user?.email}</div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => go('/workspace')}>
                  <Inbox className="h-4 w-4" /> Workspace
                </DropdownMenuItem>
                {user?.role === 'MANAGER' && (
                  <DropdownMenuItem onClick={() => go('/dashboard')}>
                    <BarChart3 className="h-4 w-4" /> Command Center
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setPasswordOpen(true)}>
                  <KeyRound className="h-4 w-4" /> Change password
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-red-600 focus:text-red-700 dark:text-red-400"
                  onClick={() => {
                    logout();
                    navigate('/');
                  }}
                >
                  <LogOut className="h-4 w-4" /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-hidden">
          <Outlet />
        </main>
      </div>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} onEmergency={() => setEmergencyOpen(true)} />
      <EmergencyDialog open={emergencyOpen} onOpenChange={setEmergencyOpen} />
      <ChangePasswordDialog open={passwordOpen} onOpenChange={setPasswordOpen} />
    </div>
  );
}
