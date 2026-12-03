import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { API_BASE, getToken } from '@/lib/api';

/**
 * Subscribes to backend SSE and invalidates react-query caches on ticket events.
 * EventSource can't send auth headers, so the JWT is passed as a query param.
 */
export function useRealtime(enabled = true) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;
    const token = getToken();
    if (!token) return;

    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      source = new EventSource(`${API_BASE}/api/events?token=${encodeURIComponent(token)}`);
      const invalidate = () => {
        queryClient.invalidateQueries({ queryKey: ['tickets'] });
        queryClient.invalidateQueries({ queryKey: ['ticket'] });
        queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        queryClient.invalidateQueries({ queryKey: ['kpi'] });
      };
      source.addEventListener('ticket.created', invalidate);
      source.addEventListener('ticket.updated', invalidate);
      source.addEventListener('ticket.worklog', invalidate);
      source.addEventListener('sla.warning', invalidate);
      source.onerror = () => {
        source?.close();
        retry = setTimeout(connect, 5000);
      };
    };

    connect();
    return () => {
      source?.close();
      if (retry) clearTimeout(retry);
    };
  }, [enabled, queryClient]);
}
