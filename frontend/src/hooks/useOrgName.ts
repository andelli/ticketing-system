import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const DEFAULT_ORG_NAME = 'TAC RapidNet';

export const DEFAULT_DIVISIONS = [
  'NOC IP Core',
  'Direktorat Operasional',
  'Direktorat Infrastruktur',
  'Direktorat Komersil',
  'Direktorat Technical',
];

export const DEFAULT_ROLE_LABELS = {
  ENGINEER: 'ENGINEER · NOC Staff',
  MANAGER: 'MANAGER · IP Core Lead',
};

interface PublicConfigResponse {
  org_name: string;
  divisions?: string[];
  role_labels?: Partial<Record<'ENGINEER' | 'MANAGER', string>>;
}

export interface OrgConfig {
  org_name: string;
  divisions: string[];
  role_labels: { ENGINEER: string; MANAGER: string };
}

export function useOrgConfig(): OrgConfig {
  const { data } = useQuery({
    queryKey: ['org-name'],
    queryFn: () => api.get<PublicConfigResponse>('/api/public/settings'),
    staleTime: 5 * 60 * 1000,
  });

  return {
    org_name: data?.org_name?.trim() || DEFAULT_ORG_NAME,
    divisions: Array.isArray(data?.divisions) && data.divisions.length > 0 ? data.divisions : DEFAULT_DIVISIONS,
    role_labels: { ...DEFAULT_ROLE_LABELS, ...(data?.role_labels ?? {}) },
  };
}

export function useOrgName() {
  const { org_name } = useOrgConfig();

  useEffect(() => {
    document.title = org_name;
  }, [org_name]);

  return org_name;
}
