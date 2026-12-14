import { useQuery } from '@tanstack/react-query';
import { api } from '../api/api';
import { writePublicFile } from '../storage/public-files';
import { categoryPreviewLimit } from './category-cache';
import { useDataState } from './DataProvider';

const keys = {
  categories: ['public', api.origin, 'categories', 'main'],
  health: ['public', api.origin, 'health'],
} as const;

export function usePublicCategories(enabled: boolean) {
  const { snapshot } = useDataState();
  return useQuery({
    queryKey: keys.categories,
    enabled,
    queryFn: async ({ signal }) => {
      const items = (await api.categories(signal)).slice(0, categoryPreviewLimit);
      if (api.origin && !signal.aborted) {
        await writePublicFile('nat003-categories', { origin: api.origin, updatedAt: Date.now(), items });
      }
      return items;
    },
    initialData: snapshot?.items,
    initialDataUpdatedAt: snapshot?.updatedAt,
    refetchOnReconnect: 'always',
  });
}

export function useServerHealth(enabled: boolean) {
  return useQuery({
    queryKey: keys.health,
    enabled: enabled && Boolean(api.origin),
    retry: false,
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const live = await api.liveness(signal);
      const ready = await api.readiness(signal);
      return { live, ready };
    },
  });
}
