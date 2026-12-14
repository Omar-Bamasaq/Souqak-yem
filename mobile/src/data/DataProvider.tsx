import NetInfo from '@react-native-community/netinfo';
import { focusManager, onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { api } from '../api/api';
import { retryDelay, shouldRetry } from '../api/retry';
import { readPublicFile } from '../storage/public-files';
import { decodeCategorySnapshot, type CategorySnapshot } from './category-cache';

const client = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 120_000, gcTime: 600_000, retry: shouldRetry, retryDelay },
    mutations: { retry: false },
  },
});

type DataState = { online: boolean | null; hydrated: boolean; snapshot?: CategorySnapshot };
const DataContext = createContext<DataState>({ online: null, hydrated: false });

// Device connectivity alone is not proof that the Souqak server can be reached.
NetInfo.configure({ reachabilityShouldRun: () => false });

export function DataProvider({ children }: PropsWithChildren) {
  const [online, setOnline] = useState<boolean | null>(null);
  const [cache, setCache] = useState<Pick<DataState, 'hydrated' | 'snapshot'>>({ hydrated: false });

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      setOnline(state.isConnected);
      onlineManager.setOnline(state.isConnected !== false);
    });
    focusManager.setFocused(AppState.currentState === 'active');
    const focus = AppState.addEventListener('change', (status) => {
      focusManager.setFocused(status === 'active');
      if (status === 'active') void NetInfo.refresh().catch(() => undefined);
    });
    return () => { unsubscribe(); focus.remove(); };
  }, []);

  useEffect(() => {
    let active = true;
    void readPublicFile('nat003-categories').then((stored) => {
      if (active) setCache({ hydrated: true, snapshot: api.origin ? decodeCategorySnapshot(stored, api.origin) : undefined });
    });
    return () => { active = false; };
  }, []);

  return (
    <QueryClientProvider client={client}>
      <DataContext.Provider value={{ online, ...cache }}>{children}</DataContext.Provider>
    </QueryClientProvider>
  );
}

export function useDataState() {
  return useContext(DataContext);
}
