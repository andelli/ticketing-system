import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  ChevronDown,
  Command as CommandIcon,
  Inbox,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  Plus,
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
import { Badge } from '@/components/ui/badge';
import { CommandPalette } from '@/components/CommandPalette';
import { EmergencyDialog } from '@/components/EmergencyDialog';
import { useAuth } from '@/lib/auth';
import { useRealtime } from '@/hooks/useRealtime';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';

function currentShift() {
  const h = new Date().getHours();
  if (h >= 8 && h < 16) return { label: 'Pagi', time: '08:00–16:00', tone: 'success' as const };
  if (h >= 16) return { label: 'Sore', time: '16:00–00:00', tone: 'warning' as const };
  return { label: 'Malam', time: '00:00–08:00', tone: 'info' as const };
}

const navMain = [
  { to: '/workspace', label: 'Workspace', icon: Inbox },
  { to: '/tickets', label: 'Semua Tiket', icon: TicketIcon },
];

const navManager = [
  { to: '/dashboard', label: 'Command Center', icon: BarChart3 },
  { to: '/settings', label: 'Pengaturan', icon: Settings },
];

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
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/10 ring-1 ring-primary/20">
        <LayoutGrid className="h-4 w-4 text-primary" />
      </div>
      <div className="leading-tight">
        <div className="font-display text-sm font-semibold tracking-tight text-foreground">IP CORE</div>
        <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Ticketing · NOC</div>
      </div>
    </div>
  );
}

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { theme, toggle: toggleTheme } = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const shift = currentShift();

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
        <div className="p-3">
          <Button className="w-full justify-start" onClick={() => go('/workspace?new=1')}>
            <Plus className="h-4 w-4" /> Buat Tiket Baru
          </Button>
        </div>
        <nav className="flex flex-1 flex-col gap-5 px-2 pt-1">
          <NavSection items={navMain} />
          {user?.role === 'MANAGER' && (
            <div>
              <div className="px-3 pb-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">Manajemen</div>
              <NavSection items={navManager} />
            </div>
          )}
        </nav>
        <div className="border-t border-border px-3 py-2.5 text-[10px] text-muted-foreground">IP Core NOC · v1.0</div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="absolute left-0 top-0 flex h-full w-72 max-w-[85vw] flex-col border-r border-border bg-card shadow-large">
            <div className="flex h-16 items-center justify-between border-b border-border px-4">
              <Brand />
              <Button variant="ghost" size="icon" onClick={() => setMobileOpen(false)} aria-label="Tutup menu">
                <X className="h-5 w-5" />
              </Button>
            </div>
            <div className="p-3">
              <Button className="w-full justify-start" onClick={() => go('/workspace?new=1')}>
                <Plus className="h-4 w-4" /> Buat Tiket Baru
              </Button>
            </div>
            <nav className="flex flex-1 flex-col gap-5 overflow-y-auto px-2 pt-1 scrollbar-thin">
              <NavSection items={navMain} onNavigate={() => setMobileOpen(false)} />
              {user?.role === 'MANAGER' && (
                <div>
                  <div className="px-3 pb-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">Manajemen</div>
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
                className="w-full justify-start text-destructive hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-500/10"
                onClick={() => {
                  setMobileOpen(false);
                  logout();
                  navigate('/');
                }}
              >
                <LogOut className="h-4 w-4" /> Keluar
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
            aria-label="Buka menu"
          >
            <Menu className="h-5 w-5" />
          </Button>

          <button
            onClick={() => setPaletteOpen(true)}
            className="group flex h-11 min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-background px-3 text-sm text-muted-foreground transition-colors hover:border-muted-foreground/40 md:max-w-md"
          >
            <CommandIcon className="h-4 w-4 shrink-0" />
            <span className="truncate">Cari tiket, Ticket ID, Service ID…</span>
            <kbd className="ml-auto hidden rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground lg:inline">
              ⌘K
            </kbd>
          </button>

          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
            <Badge variant={shift.tone} className="hidden font-mono lg:inline-flex">
              Shift {shift.label} · {shift.time}
            </Badge>
            <Button variant="ghost" size="icon" onClick={toggleTheme} title="Ganti tema" aria-label="Ganti tema">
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
                <DropdownMenuItem
                  className="text-red-600 focus:text-red-700 dark:text-red-400"
                  onClick={() => {
                    logout();
                    navigate('/');
                  }}
                >
                  <LogOut className="h-4 w-4" /> Keluar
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
    </div>
  );
}
