import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Inbox,
  LayoutDashboard,
  Search,
  Settings,
  Ticket as TicketIcon,
  Zap,
} from 'lucide-react';
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from '@/components/ui/command';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { PaginatedTickets, Ticket } from '@/lib/types';
import { CategoryBadge, PriorityBadge } from '@/components/ticket-badges';

export function CommandPalette({
  open,
  onOpenChange,
  onEmergency,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onEmergency: () => void;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [term, setTerm] = useState('');

  useEffect(() => {
    if (!open) setTerm('');
  }, [open]);

  const { data } = useQuery({
    queryKey: ['tickets', 'command'],
    queryFn: () => api.get<PaginatedTickets>('/api/tickets?page_size=100&sort_by=createdAt&sort_dir=desc'),
    enabled: open,
  });

  const results = useMemo(() => {
    const items = data?.items ?? [];
    if (!term.trim()) return items.slice(0, 8);
    const t = term.toLowerCase();
    return items
      .filter((tk) =>
        [tk.ticketId, tk.title, tk.helpdeskTicketId, tk.customerServiceId, tk.workOrderNumber, tk.circuitId]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(t)),
      )
      .slice(0, 12);
  }, [data, term]);

  const go = (path: string) => {
    onOpenChange(false);
    navigate(path);
  };

  const openTicket = (t: Ticket) => go(`/workspace?ticket=${t.id}`);

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Search tickets, Ticket ID, Service ID, Work Order…" value={term} onValueChange={setTerm} />
      <CommandList>
        <CommandEmpty>No results.</CommandEmpty>

        <CommandGroup heading="Quick Actions">
          <CommandItem
            onSelect={() => {
              onOpenChange(false);
              onEmergency();
            }}
          >
            <Zap className="h-4 w-4 text-red-500" /> Emergency Quick-Log P1
          </CommandItem>
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Navigation">
          <CommandItem onSelect={() => go('/overview')}>
            <LayoutDashboard className="h-4 w-4" /> Dashboard
          </CommandItem>
          <CommandItem onSelect={() => go('/workspace')}>
            <Inbox className="h-4 w-4" /> Workspace
          </CommandItem>
          <CommandItem onSelect={() => go('/tickets')}>
            <TicketIcon className="h-4 w-4" /> Ticket Archive
          </CommandItem>
          {user?.role === 'MANAGER' && (
            <>
              <CommandItem onSelect={() => go('/dashboard')}>
                <BarChart3 className="h-4 w-4" /> Manager Command Center
              </CommandItem>
              <CommandItem onSelect={() => go('/settings')}>
                <Settings className="h-4 w-4" /> System Settings
              </CommandItem>
            </>
          )}
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Tickets">
          {results.map((t) => (
            <CommandItem key={t.id} value={`${t.ticketId} ${t.title}`} onSelect={() => openTicket(t)} className="flex items-center gap-2">
              <CategoryBadge category={t.category} />
              <span className="font-mono text-xs text-muted-foreground">{t.ticketId}</span>
              <span className="truncate">{t.title}</span>
              <PriorityBadge priority={t.priority} className="ml-auto" />
            </CommandItem>
          ))}
          {results.length === 0 && (
            <div className="px-2 py-3 text-xs text-muted-foreground">
              <Search className="mr-1 inline h-3 w-3" /> No matching tickets.
            </div>
          )}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
