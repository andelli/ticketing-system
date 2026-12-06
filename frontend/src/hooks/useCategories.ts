import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { TicketCategory } from '@/lib/types';

export interface CategoriesResponse {
  categories: TicketCategory[];
  colors: string[];
}

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: () => api.get<CategoriesResponse>('/api/categories'),
    staleTime: 60_000,
  });
}

export function useCategoryMap() {
  const query = useCategories();
  const map = new Map<string, TicketCategory>();
  for (const c of query.data?.categories ?? []) map.set(c.code, c);
  return { ...query, map };
}
