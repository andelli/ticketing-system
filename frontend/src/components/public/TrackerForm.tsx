import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, Loader2, Clock, UserCheck, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { api, assetUrl } from '@/lib/api';
import type { PublicTrack } from '@/lib/types';
import { ApprovalBadge, CategoryBadge, PriorityBadge, StatusBadge } from '@/components/ticket-badges';
import { formatDateTime } from '@/lib/utils';

export function TrackerForm({ initialTicketId }: { initialTicketId?: string }) {
  const [input, setInput] = useState(initialTicketId ?? '');
  const [active, setActive] = useState(initialTicketId ?? '');

  useEffect(() => {
    if (initialTicketId) {
      setInput(initialTicketId);
      setActive(initialTicketId);
    }
  }, [initialTicketId]);

  const { data, isFetching, isError, error } = useQuery({
    queryKey: ['public-track', active],
    queryFn: () => api.get<PublicTrack>(`/api/public/track/${encodeURIComponent(active)}`),
    enabled: !!active,
    retry: false,
  });

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (input.trim()) setActive(input.trim().toUpperCase());
        }}
        className="flex gap-2"
      >
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="NOC-ISR-202612-0001"
          className="font-mono"
        />
        <Button type="submit" disabled={isFetching}>
          {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          Lacak
        </Button>
      </form>

      {isError && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          {error instanceof Error ? error.message : 'Tiket tidak ditemukan'}
        </div>
      )}

      {data && (
        <div className="space-y-3">
          <div className="rounded-md border border-border bg-surface p-3">
            <div className="flex flex-wrap items-center gap-2">
              <CategoryBadge category={data.category} />
              <PriorityBadge priority={data.priority} />
              <StatusBadge status={data.status} />
              <ApprovalBadge status={data.approvalStatus} />
              <span className="ml-auto font-mono text-xs text-muted-foreground">{data.ticketId}</span>
            </div>
            <div className="mt-2 text-sm font-medium">{data.title}</div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <UserCheck className="h-3.5 w-3.5" /> Engineer: {data.assignedEngineer ?? 'Belum ditugaskan'}
              </div>
              <div className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" /> SLA target: {data.slaTargetMinutes} menit
              </div>
              <div>Dibuat: {formatDateTime(data.createdAt)}</div>
              <div>Divisi: {data.requesterDivision ?? '-'}</div>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <FileText className="h-3.5 w-3.5" /> Progress Publik
            </div>
            {data.updates.length === 0 ? (
              <div className="rounded-md border border-border bg-surface p-3 text-xs text-muted-foreground">
                Belum ada update publik. Tim IP Core sedang menangani permintaan Anda.
              </div>
            ) : (
              <div className="space-y-2">
                {data.updates.map((u, i) => (
                  <div key={i} className="rounded-md border border-border bg-surface p-3">
                    <div className="mb-1 flex items-center justify-between text-[11px] text-muted-foreground">
                      <span className="font-medium text-foreground">{u.author}</span>
                      <span className="font-mono">{formatDateTime(u.createdAt)}</span>
                    </div>
                    <p className="whitespace-pre-wrap text-xs">{u.body}</p>
                    {u.attachments.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {u.attachments.map((a, j) =>
                          a.mimeType.startsWith('image/') ? (
                            <a key={j} href={assetUrl(a.url)} target="_blank" rel="noreferrer">
                              <img src={assetUrl(a.url)} alt={a.filename} className="h-16 w-16 rounded border border-border object-cover" />
                            </a>
                          ) : (
                            <a key={j} href={assetUrl(a.url)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-1 text-[11px]">
                              <FileText className="h-3 w-3" /> {a.filename}
                            </a>
                          ),
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {data.status === 'RESOLVED' || data.status === 'CLOSED' ? (
            <Badge variant="success" className="w-full justify-center py-2">Pekerjaan telah diselesaikan</Badge>
          ) : null}
        </div>
      )}
    </div>
  );
}
