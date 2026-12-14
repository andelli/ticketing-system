import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const DEFAULT_ORG_NAME = 'TAC RapidNet';

export function useOrgName() {
  const { data } = useQuery({
    queryKey: ['org-name'],
    queryFn: () => api.get<{ org_name: string }>('/api/public/settings'),
    staleTime: 5 * 60 * 1000,
  });

  const orgName = data?.org_name?.trim() || DEFAULT_ORG_NAME;

  useEffect(() => {
    document.title = orgName;
  }, [orgName]);

  return orgName;
}
