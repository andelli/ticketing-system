import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Inbox, Loader2, Plus, Search, SlidersHorizontal, Filter, PanelRightOpen } from 'lucide-react';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { CategoryBadge, PriorityBadge, SlaCountdown, StatusBadge } from '@/components/ticket-badges';
import { TicketDetail } from '@/components/tickets/TicketDetail';
import { NewTicketDialog } from '@/components/tickets/NewTicketDialog';
import { useCategories } from '@/hooks/useCategories';
import { useIsMobile } from '@/hooks/useIsMobile';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn, workerNames } from '@/lib/utils';
import type { PaginatedTickets, Ticket, TicketCategory } from '@/lib/types';

const SCOPES = [
  { value: 'active', label: 'Active', icon: Filter },
  { value: 'my', label: 'My Tickets', icon: Inbox },
  { value: 'unassigned', label: 'Unassigned', icon: Inbox },
  { value: 'pending_approval', label: 'Pending Approval', icon: SlidersHorizontal },
  { value: 'pending_external', label: 'Pending External', icon: SlidersHorizontal },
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
        {ticket.approvalStatus === 'PENDING_APPROVAL' && (
          <Badge variant="warning" className="px-1 py-0 text-[8px]">APPROVAL</Badge>
        )}
        {ticket.isExternalRequest && <Badge variant="purple" className="text-[8px]">DIVISION</Badge>}
        <span className="ml-auto">
          <SlaCountdown ticket={ticket} compact />
        </span>
      </div>
      <div className="mt-1 truncate text-[13px] font-medium leading-snug">{ticket.title}</div>
      <div className="mt-1 flex items-center gap-2 text-[10px] text-muted-foreground">
        <span className="font-mono">{ticket.ticketId}</span>
        <StatusBadge status={ticket.status} />
        <span className="ml-auto truncate">{workerNames(ticket.workers)}</span>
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
  categories: TicketCategory[];
  scopes: typeof SCOPES;
  total: number;
  items: Ticket[];
  isLoading: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  collapsed?: boolean;
  onExpandDetail?: () => void;
}

function QueuePane({
  category,
  setCategory,
  scope,
  setScope,
  search,
  setSearch,
  categories,
  scopes,
  total,
  items,
  isLoading,
  selectedId,
  onSelect,
  onNew,
  collapsed,
  onExpandDetail,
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
              placeholder="Search ticket / Ticket ID…"
              className="h-11 pl-8 text-sm"
            />
          </div>
          {collapsed && selectedId && onExpandDetail && (
            <Button variant="outline" size="icon" onClick={onExpandDetail} title="Show detail" aria-label="Show detail">
              <PanelRightOpen className="h-4 w-4" />
            </Button>
          )}
          <Button className="shrink-0" onClick={onNew}>
            <Plus className="h-4 w-4" /> <span className="hidden sm:inline">New</span>
          </Button>
        </div>

        <Tabs value={category} onValueChange={setCategory}>
          <TabsList className="flex w-full overflow-x-auto">
            <TabsTrigger value="ALL" className="flex-1 whitespace-nowrap text-[11px]">All</TabsTrigger>
            {categories.map((c) => (
              <TabsTrigger key={c.code} value={c.code} title={c.name} className="flex-1 whitespace-nowrap text-[11px]">
                {c.name}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="flex flex-wrap gap-1.5">
          {scopes.map((s) => (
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

      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <div>
          <div className="text-[11px] font-semibold text-foreground">Workspace</div>
          <div className="text-[10px] text-muted-foreground">Active tickets · execution &amp; updates</div>
        </div>
        <span className="font-mono text-[10px] text-muted-foreground">{total} tickets</span>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        {isLoading ? (
          <div className="flex items-center justify-center py-10 text-xs text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading queue…
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-1 py-12 text-xs text-muted-foreground">
            <Inbox className="h-6 w-6" />
            No tickets match this filter.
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

function EmptyDetail() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
      <Inbox className="h-8 w-8" />
      Select a ticket from the queue to view details.
    </div>
  );
}

export function WorkspacePage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isMobile = useIsMobile();
  const { data: categoryData } = useCategories();
  const categories = (categoryData?.categories ?? []).filter((c) => c.active);
  const scopes = user?.role === 'MANAGER' ? SCOPES : SCOPES.filter((s) => s.value !== 'pending_approval');
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('ticket');
  const [category, setCategory] = useState('ALL');
  const [scope, setScope] = useState('active');
  const [search, setSearch] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(true);

  useEffect(() => {
    if (selectedId) setDetailOpen(true);
  }, [selectedId]);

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
    setDetailOpen(true);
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
    if (!isMobile && detailOpen && !selectedId && items.length > 0) {
      const next = new URLSearchParams(params);
      next.set('ticket', items[0].id);
      setParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length, selectedId, isMobile, detailOpen]);

  const queuePane = (
    <QueuePane
      category={category}
      setCategory={setCategory}
      scope={scope}
      setScope={setScope}
      search={search}
      setSearch={setSearch}
      categories={categories}
      scopes={scopes}
      total={data?.total ?? 0}
      items={items}
      isLoading={isLoading}
      selectedId={selectedId}
      onSelect={select}
      onNew={() => setNewOpen(true)}
      collapsed={!detailOpen}
      onExpandDetail={() => setDetailOpen(true)}
    />
  );

  const dialog = (
    <NewTicketDialog
      open={newOpen}
      onOpenChange={setNewOpen}
      onCreated={(t) => {
        queryClient.invalidateQueries({ queryKey: ['tickets'] });
        const awaitingApproval = t.approvalStatus === 'PENDING_APPROVAL';
        if (user?.role !== 'MANAGER' && awaitingApproval) {
          toast.info('Ticket submitted — awaiting manager approval.');
          return;
        }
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

  if (!detailOpen) {
    return (
      <>
        <div className="h-full">{queuePane}</div>
        {dialog}
      </>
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
          {selectedId ? (
            <TicketDetail ticketId={selectedId} onCollapse={() => setDetailOpen(false)} />
          ) : (
            <EmptyDetail />
          )}
        </ResizablePanel>
      </ResizablePanelGroup>
      {dialog}
    </>
  );
}
