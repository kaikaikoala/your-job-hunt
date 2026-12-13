export const applicationKeys = {
  all: ['applications'] as const,
  dashboard: () => [...applicationKeys.all, 'dashboard'] as const,
};
