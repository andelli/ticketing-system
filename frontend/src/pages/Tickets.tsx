import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { CategoryBadge, PriorityBadge, SlaCountdown, StatusBadge } from '@/components/ticket-badges';
import { api, downloadFile } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCategories } from '@/hooks/useCategories';
import { cn, formatDateTime, workerNames } from '@/lib/utils';
import type { PaginatedTickets, Ticket, User } from '@/lib/types';

const STATUSES = ['OPEN', 'IN_PROGRESS', 'PENDING', 'RESOLVED', 'CLOSED'];
const PRIORITIES = ['P1', 'P2', 'P3', 'P4'];

interface Filters {
  search: string;
  status: string;
  priority: string;
  category: string;
  assignee: string;
  dateFrom: string;
  dateTo: string;
}

const emptyFilters: Filters = { search: '', status: '', priority: '', category: '', assignee: '', dateFrom: '', dateTo: '' };

function buildQuery(f: Filters) {
  const p = new URLSearchParams();
  if (f.search.trim()) p.set('search', f.search.trim());
  if (f.status) p.set('status', f.status);
  if (f.priority) p.set('priority', f.priority);
  if (f.category) p.set('category', f.category);
  if (f.assignee) p.set('assignee_id', f.assignee);
  if (f.dateFrom) p.set('date_from', f.dateFrom);
  if (f.dateTo) p.set('date_to', f.dateTo);
  return p;
}

export function TicketsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isManager = user?.role === 'MANAGER';
  const { data: categoryData } = useCategories();
  const categoryOptions = (categoryData?.categories ?? []).filter((c) => c.active).map((c) => c.code);
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [sorting, setSorting] = useState<SortingState>([{ id: 'createdAt', desc: true }]);
  const [page, setPage] = useState(0);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const pageSize = 25;

  const query = useMemo(() => {
    const p = buildQuery(filters);
    p.set('page_size', '200');
    p.set('sort_by', 'createdAt');
    p.set('sort_dir', 'desc');
    return p.toString();
  }, [filters]);

  const { data, isLoading } = useQuery({
    queryKey: ['tickets', 'master', query],
    queryFn: () => api.get<PaginatedTickets>(`/api/tickets?${query}`),
  });

  const { data: engData } = useQuery({
    queryKey: ['staff'],
    queryFn: () => api.get<{ staff: User[] }>('/api/auth/staff'),
  });

  const columns = useMemo<ColumnDef<Ticket>[]>(
    () => [
      {
        id: 'ticket',
        header: 'Ticket',
        enableSorting: false,
        cell: ({ row }) => {
          const t = row.original;
          const refs = [t.helpdeskTicketId && `HD ${t.helpdeskTicketId}`, t.customerServiceId && `SVC ${t.customerServiceId}`]
            .filter(Boolean)
            .join(' · ');
          return (
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <CategoryBadge category={t.category} />
                <span className="font-mono text-[11px] text-primary">{t.ticketId}</span>
              </div>
              <div className="mt-0.5 max-w-[380px] truncate text-xs font-medium">{t.title}</div>
              {refs && <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">{refs}</div>}
            </div>
          );
        },
      },
      { accessorKey: 'priority', header: 'Priority', cell: ({ row }) => <PriorityBadge priority={row.original.priority} /> },
      { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      {
        id: 'assignee',
        header: 'In Progress By',
        cell: ({ row }) => <span className="whitespace-nowrap text-xs">{workerNames(row.original.workers, '—')}</span>,
      },
      {
        id: 'sla',
        header: 'SLA',
        cell: ({ row }) => <SlaCountdown ticket={row.original} compact />,
      },
      {
        accessorKey: 'createdAt',
        header: 'Created',
        cell: ({ row }) => <span className="whitespace-nowrap text-[11px] text-muted-foreground">{formatDateTime(row.original.createdAt)}</span>,
      },
      {
        id: 'actions',
        header: '',
        cell: ({ row }) => (
          <Button
            variant="ghost"
            size="iconSm"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/workspace?ticket=${row.original.id}`);
            }}
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </Button>
        ),
      },
    ],
    [navigate],
  );

  const tableData = useMemo(() => data?.items ?? [], [data]);

  const table = useReactTable({
    data: tableData,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const rows = table.getRowModel().rows;
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const pageRows = rows.slice(page * pageSize, page * pageSize + pageSize);
  const hasFilters = Object.values(filters).some(Boolean);

  const doExport = async (format: 'xlsx' | 'csv') => {
    try {
      const p = buildQuery(filters);
      p.set('format', format);
      await downloadFile(`/api/tickets/export?${p.toString()}`, `tickets.${format}`);
      toast.success(`${format.toUpperCase()} export completed`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Export failed');
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 border-b border-border bg-surface px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div>
            <h1 className="text-sm font-semibold">{isManager ? 'Archive & Export' : 'Ticket Archive'}</h1>
            <p className="text-[11px] text-muted-foreground">
              All statuses · historical search{isManager ? ' & export' : ''} · {data?.total ?? 0} tickets{hasFilters ? ' (filtered)' : ''}
            </p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Badge variant="outline" className="font-mono text-[10px]">
              {rows.length} rows
            </Badge>
            {isManager && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="default">
                    <Download className="h-3.5 w-3.5" /> Export Ticket Data
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => void doExport('xlsx')}>
                    <FileSpreadsheet className="h-4 w-4" /> Excel (.xlsx)
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => void doExport('csv')}>
                    <FileText className="h-4 w-4" /> CSV (.csv)
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={filters.search}
              onChange={(e) => {
                setFilters((f) => ({ ...f, search: e.target.value }));
                setPage(0);
              }}
              placeholder="Search Ticket ID, Service ID, Work Order…"
              className="h-11 pl-8 text-sm"
            />
          </div>
          <FilterSelect value={filters.status} placeholder="Status" options={STATUSES} onChange={(v) => setFilters((f) => ({ ...f, status: v }))} />
          <FilterSelect value={filters.category} placeholder="Category" options={categoryOptions} onChange={(v) => setFilters((f) => ({ ...f, category: v }))} />
          <Button
            size="sm"
            variant={showAdvanced ? 'secondary' : 'outline'}
            className="text-sm"
            onClick={() => setShowAdvanced((v) => !v)}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" /> Filter
          </Button>
          {showAdvanced && (
            <>
              <FilterSelect value={filters.priority} placeholder="Priority" options={PRIORITIES} onChange={(v) => setFilters((f) => ({ ...f, priority: v }))} />
              <Select value={filters.assignee || 'all'} onValueChange={(v) => setFilters((f) => ({ ...f, assignee: v === 'all' ? '' : v }))}>
                <SelectTrigger className="h-11 w-[160px] text-sm"><SelectValue placeholder="In Progress By" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Workers</SelectItem>
                  <SelectItem value="unassigned">Unassigned</SelectItem>
                  {engData?.staff.map((e) => (
                    <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="date"
                value={filters.dateFrom}
                onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
                className="h-11 w-[145px] text-sm"
              />
              <Input
                type="date"
                value={filters.dateTo}
                onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
                className="h-11 w-[145px] text-sm"
              />
            </>
          )}
          {hasFilters && (
            <Button size="sm" variant="ghost" className="text-sm" onClick={() => { setFilters(emptyFilters); setPage(0); }}>
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </Button>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto scrollbar-thin">
        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-xs text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading tickets…
          </div>
        ) : (
          <Table>
            <TableHeader className="sticky top-0 z-10 bg-card">
              {table.getHeaderGroups().map((hg) => (
                <TableRow key={hg.id} className="hover:bg-transparent">
                  {hg.headers.map((header) => (
                    <TableHead
                      key={header.id}
                      className={cn(header.column.getCanSort() && 'cursor-pointer select-none')}
                      onClick={header.column.getToggleSortingHandler()}
                    >
                      <span className="inline-flex items-center gap-1">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {header.column.getIsSorted() === 'asc' && <ArrowUp className="h-3 w-3" />}
                        {header.column.getIsSorted() === 'desc' && <ArrowDown className="h-3 w-3" />}
                      </span>
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {pageRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="py-12 text-center text-xs text-muted-foreground">
                    No tickets match the current filters.
                  </TableCell>
                </TableRow>
              ) : (
                pageRows.map((row) => (
                  <TableRow
                    key={row.id}
                    className="cursor-pointer"
                    onClick={() => navigate(`/workspace?ticket=${row.original.id}`)}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-between border-t border-border px-4 py-2 text-[11px] text-muted-foreground">
        <span>
          Page {page + 1} of {totalPages} · showing {pageRows.length} of {rows.length} rows
        </span>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="iconSm" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
            <ChevronLeft className="h-3.5 w-3.5" />
          </Button>
          <Button variant="outline" size="iconSm" disabled={page >= totalPages - 1} onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}>
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}

function FilterSelect({
  value,
  placeholder,
  options,
  onChange,
}: {
  value: string;
  placeholder: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  return (
    <Select value={value || 'all'} onValueChange={(v) => onChange(v === 'all' ? '' : v)}>
      <SelectTrigger className="h-11 w-[130px] text-sm"><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{placeholder}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o} value={o}>{o}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
