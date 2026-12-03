import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Inbox, Loader2, Plus, Search, SlidersHorizontal, Filter } from 'lucide-react';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { CategoryBadge, PriorityBadge, SlaCountdown, StatusBadge } from '@/components/ticket-badges';
import { TicketDetail } from '@/components/tickets/TicketDetail';
import { NewTicketDialog } from '@/components/tickets/NewTicketDialog';
import { useIsMobile } from '@/hooks/useIsMobile';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import type { PaginatedTickets, Ticket } from '@/lib/types';

const CATEGORY_TABS = [
  { value: 'ALL', label: 'Semua' },
  { value: 'INC', label: 'INC' },
  { value: 'ISR', label: 'ISR' },
  { value: 'CRQ', label: 'CRQ' },
  { value: 'ACT', label: 'ACT' },
];

const SCOPES = [
  { value: 'active', label: 'Aktif', icon: Filter },
  { value: 'my', label: 'Tiket Saya', icon: Inbox },
  { value: 'unassigned', label: 'Belum Diambil', icon: Inbox },
  { value: 'pending_approval', label: 'Perlu Approval', icon: SlidersHorizontal },
  { value: 'pending_external', label: 'Menunggu Eksternal', icon: SlidersHorizontal },
];

function TicketRow({
  ticket,
  selected,
  onClick,
}: {
  ticket: Ticket;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'w-full border-l-[3px] px-3.5 py-3 text-left transition-colors',
        selected ? 'border-l-primary bg-primary/10' : 'border-l-transparent hover:bg-muted',
      )}
    >
      <div className="flex items-center gap-1.5">
        <CategoryBadge category={ticket.category} />
        <PriorityBadge priority={ticket.priority} />
        {ticket.isExternalRequest && <Badge variant="purple" className="text-[8px]">DIVISI</Badge>}
        <span className="ml-auto">
          <SlaCountdown ticket={ticket} compact />
        </span>
      </div>
      <div className="mt-1 truncate text-[13px] font-medium leading-snug">{ticket.title}</div>
      <div className="mt-1 flex items-center gap-2 text-[10px] text-muted-foreground">
        <span className="font-mono">{ticket.ticketId}</span>
        <StatusBadge status={ticket.status} />
        <span className="ml-auto truncate">{ticket.assignedTo?.name ?? 'Belum diambil'}</span>
      </div>
    </button>
  );
}

interface QueuePaneProps {
  category: string;
  setCategory: (v: string) => void;
  scope: string;
  setScope: (v: string) => void;
  search: string;
  setSearch: (v: string) => void;
  total: number;
  items: Ticket[];
  isLoading: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
}

function QueuePane({
  category,
  setCategory,
  scope,
  setScope,
  search,
  setSearch,
  total,
  items,
  isLoading,
  selectedId,
  onSelect,
  onNew,
}: QueuePaneProps) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      <div className="shrink-0 space-y-2 border-b border-border p-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari tiket / Ticket ID…"
              className="h-11 pl-8 text-sm"
            />
          </div>
          <Button className="shrink-0" onClick={onNew}>
            <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Baru</span>
          </Button>
        </div>

        <Tabs value={category} onValueChange={setCategory}>
          <TabsList className="grid w-full grid-cols-5">
            {CATEGORY_TABS.map((t) => (
              <TabsTrigger key={t.value} value={t.value} className="text-[11px]">
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="flex flex-wrap gap-1.5">
          {SCOPES.map((s) => (
            <button
              key={s.value}
              onClick={() => setScope(s.value)}
              className={cn(
                'rounded border px-2.5 py-1 text-[11px] transition-colors',
                scope === s.value
                  ? 'border-primary/40 bg-primary/10 text-primary'
                  : 'border-border bg-background text-muted-foreground hover:text-foreground',
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between border-b border-border px-3 py-2 text-[10px] uppercase tracking-wide text-muted-foreground">
        <span>Antrian</span>
        <span className="font-mono">{total} tiket</span>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        {isLoading ? (
          <div className="flex items-center justify-center py-10 text-xs text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Memuat queue…
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-1 py-12 text-xs text-muted-foreground">
            <Inbox className="h-6 w-6" />
            Tidak ada tiket pada filter ini.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {items.map((t) => (
              <TicketRow key={t.id} ticket={t} selected={t.id === selectedId} onClick={() => onSelect(t.id)} />
            ))}
          </div>
        )}
      </ScrollArea>
    </div>
  );
}

function EmptyDetail({ onNew }: { onNew: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
      <Inbox className="h-8 w-8" />
      Pilih tiket dari queue untuk melihat detail.
      <Button variant="outline" onClick={onNew}>
        <Plus className="h-4 w-4" /> Buat Tiket Baru
      </Button>
    </div>
  );
}

export function WorkspacePage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isMobile = useIsMobile();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('ticket');
  const [category, setCategory] = useState('ALL');
  const [scope, setScope] = useState('active');
  const [search, setSearch] = useState('');
  const [newOpen, setNewOpen] = useState(false);

  useEffect(() => {
    if (params.get('new') === '1') {
      setNewOpen(true);
      const next = new URLSearchParams(params);
      next.delete('new');
      setParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const query = useMemo(() => {
    const p = new URLSearchParams();
    if (category !== 'ALL') p.set('category', category);
    p.set('scope', scope);
    if (search.trim()) p.set('search', search.trim());
    p.set('page_size', '100');
    p.set('sort_by', 'createdAt');
    p.set('sort_dir', 'desc');
    return p.toString();
  }, [category, scope, search]);

  const { data, isLoading } = useQuery({
    queryKey: ['tickets', 'workspace', query, user?.id],
    queryFn: () => api.get<PaginatedTickets>(`/api/tickets?${query}`),
    enabled: !!user,
  });

  const items = data?.items ?? [];

  const select = (id: string) => {
    const next = new URLSearchParams(params);
    next.set('ticket', id);
    setParams(next, { replace: true });
  };

  const clearSelection = () => {
    const next = new URLSearchParams(params);
    next.delete('ticket');
    setParams(next, { replace: true });
  };

  useEffect(() => {
    if (!isMobile && !selectedId && items.length > 0) {
      const next = new URLSearchParams(params);
      next.set('ticket', items[0].id);
      setParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length, selectedId, isMobile]);

  const queuePane = (
    <QueuePane
      category={category}
      setCategory={setCategory}
      scope={scope}
      setScope={setScope}
      search={search}
      setSearch={setSearch}
      total={data?.total ?? 0}
      items={items}
      isLoading={isLoading}
      selectedId={selectedId}
      onSelect={select}
      onNew={() => setNewOpen(true)}
    />
  );

  const dialog = (
    <NewTicketDialog
      open={newOpen}
      onOpenChange={setNewOpen}
      onCreated={(t) => {
        queryClient.invalidateQueries({ queryKey: ['tickets'] });
        select(t.id);
      }}
    />
  );

  if (isMobile) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        {selectedId ? (
          <TicketDetail ticketId={selectedId} onBack={clearSelection} />
        ) : (
          queuePane
        )}
        {dialog}
      </div>
    );
  }

  return (
    <>
      <ResizablePanelGroup direction="horizontal" className="h-full">
        <ResizablePanel defaultSize={34} minSize={24} maxSize={50} className="flex min-w-0 flex-col">
          {queuePane}
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize={66} minSize={40} className="min-w-0">
          {selectedId ? <TicketDetail ticketId={selectedId} /> : <EmptyDetail onNew={() => setNewOpen(true)} />}
        </ResizablePanel>
      </ResizablePanelGroup>
      {dialog}
    </>
  );
}
