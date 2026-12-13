import type { QueryClient } from '@tanstack/react-query';

export const applicationKeys = {
  all: ['applications'] as const,
  dashboard: () => [...applicationKeys.all, 'dashboard'] as const,
  hunt: (huntId: string) => [...applicationKeys.all, 'hunt', huntId] as const,
};

export const huntKeys = {
  all: ['hunts'] as const,
};

export function invalidateApplicationData(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: applicationKeys.all });
  qc.invalidateQueries({ queryKey: huntKeys.all });
}
