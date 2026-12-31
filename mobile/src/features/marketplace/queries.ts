import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useScreenFocused } from '../../navigation/focus';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { api } from '../../api/api';
import { asRecord } from '../../api/contracts';
import { decodeAds, type AdsPage, type CampaignPosition } from '../../api/marketplace';
import { useDataState } from '../../data/DataProvider';
import { readPublicFile, writePublicFile } from '../../storage/public-files';
import { collapsePages } from './presentation';

const publicKey = ['public', api.origin, 'marketplace'] as const;
const snapshotTtl = 6 * 60 * 60_000;
export const freshness = 90_000;
const first = { page: 1, revision: undefined as string | undefined };
type Criteria = { search?: string; category?: string; featured?: boolean; filters?: Record<string, string>; smart?: boolean };

export function useClock(interval = 10_000, enabled = true) {
  const focused = useScreenFocused();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!focused || !enabled) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const update = (active: boolean) => {
      clearInterval(timer);
      if (!active) return;
      setNow(Date.now());
      timer = setInterval(() => setNow(Date.now()), interval);
    };
    update(AppState.currentState === 'active');
    const listener = AppState.addEventListener('change', (status) => update(status === 'active'));
    return () => { clearInterval(timer); listener.remove(); };
  }, [focused, interval, enabled]);
  return now;
}

export function useDeadline(deadline: number | undefined) {
  const focused = useScreenFocused();
  const [, tick] = useState(0);
  useEffect(() => {
    if (!focused || deadline === undefined) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = (active: boolean) => {
      clearTimeout(timer);
      if (active) timer = setTimeout(() => tick((value) => value + 1),
        Math.min(Math.max(0, deadline - Date.now() + 1), 2_147_483_647));
    };
    schedule(AppState.currentState === 'active');
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') tick((value) => value + 1);
      schedule(state === 'active');
    });
    return () => { clearTimeout(timer); listener.remove(); };
  }, [deadline, focused]);
}

export function useAdsFeed(criteria: Criteria = {}, home = false, enabled = true) {
  const client = useQueryClient();
  const focused = useScreenFocused() && enabled;
  const { online } = useDataState();
  const key = [...publicKey, 'ads', criteria.search ?? '', criteria.category ?? '', Boolean(criteria.featured),
    Boolean(criteria.smart), criteria.filters ?? {}] as const;
  const headKey = [...key, 'refresh'] as const;
  const [snapshot, setSnapshot] = useState<AdsPage>();
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [refreshing, setRefreshing] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const headFlight = useRef(false);
  const query = useInfiniteQuery({
    queryKey: key, initialPageParam: first, staleTime: Infinity, gcTime: 5 * 60_000,
    enabled: focused && online !== false,
    queryFn: ({ pageParam, signal }) => api.ads({ ...criteria, ...pageParam }, signal),
    getNextPageParam: (last) => last.page < Math.min(last.pages, 100)
      ? { page: last.page + 1, revision: last.revision } : undefined,
  });
  const signature = JSON.stringify(key);
  const state = useRef({ data: query.data, pending: query.isFetching, updatedAt: query.dataUpdatedAt, online, focused, signature });
  state.current = { data: query.data, pending: query.isFetching, updatedAt: query.dataUpdatedAt, online, focused, signature };
  const refresh = async () => {
    if (state.current.online === false || state.current.pending || !state.current.focused || headFlight.current) return;
    if (!state.current.data) {
      await query.refetch();
      return;
    }
    headFlight.current = true;
    setRefreshing(true);
    try {
      const head = await client.fetchQuery({
        queryKey: headKey, gcTime: 0, retry: false,
        queryFn: ({ signal }) => api.ads(criteria, signal),
      });
      if (!state.current.focused || state.current.signature !== signature) return;
      client.setQueryData<InfiniteData<AdsPage, typeof first>>(key, (data) => {
        const previous = data?.pages[0];
        const sameSequence = previous?.revision === head.revision && previous.items.length === head.items.length &&
          previous.items.every((item, index) => item.id === head.items[index].id);
        return data && sameSequence ? { ...data, pages: [head, ...data.pages.slice(1)] }
          : { pages: [head], pageParams: [first] };
      });
      setRefreshFailed(false);
    } catch {
      if (state.current.focused && state.current.signature === signature) setRefreshFailed(true);
    } finally {
      headFlight.current = false;
      setRefreshing(false);
    }
  };
  useEffect(() => setRefreshFailed(false), [signature]);
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const last = query.data?.pages.at(-1);
  const firstPage = query.data?.pages[0];
  useEffect(() => {
    if (!home || !firstPage || !api.origin) return;
    // The offline preview omits commercial and account fields.
    const items = firstPage.items.map(({ id, title, images, adType, expiresAt }) => ({
      _id: id, title, images: images.slice(0, 1), adType,
      expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
    }));
    void writePublicFile('nat005-home', { origin: api.origin, time: firstPage.receivedAt, page: { ...firstPage, items } });
  }, [firstPage, home]);

  useEffect(() => {
    if (!home) return;
    let mounted = true;
    void readPublicFile('nat005-home').then((raw) => {
      const stored = asRecord(raw);
      if (!mounted || stored?.origin !== api.origin || typeof stored.time !== 'number' ||
          Date.now() < stored.time || Date.now() - stored.time > snapshotTtl) return;
      try { setSnapshot(decodeAds(stored.page)); } catch { /* Ignore invalid previews. */ }
    });
    return () => { mounted = false; };
  }, [home]);

  useEffect(() => {
    const listener = AppState.addEventListener('change', (status) => setActive(status === 'active'));
    return () => listener.remove();
  }, []);

  useEffect(() => {
    if (!active || !focused || online === false) return;
    if (state.current.data && Date.now() - state.current.updatedAt > 20_000) void refreshRef.current();
  }, [active, focused, online, signature]);

  useEffect(() => {
    if (!active || !focused || online === false || query.isFetching || refreshing || !firstPage) return;
    const delay = Math.max(4000, Math.min(60_000, firstPage.refreshInMs ?? 60_000));
    const timer = setTimeout(() => void refreshRef.current(), delay);
    return () => clearTimeout(timer);
  }, [active, focused, online, query.isFetching, refreshing, firstPage, query.errorUpdatedAt]);

  useEffect(() => {
    if (query.data && query.data.pages.length > 1 && last?.page === 1) {
      client.setQueryData<InfiniteData<AdsPage, typeof first>>(key, { pages: [last], pageParams: [first] });
    }
    // Only the server's restart response can replace this sequence.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.data, last, signature]);

  const pages = query.data?.pages;
  const items = useMemo(() => collapsePages(pages ?? (snapshot ? [snapshot] : [])), [pages, snapshot]);
  return { ...query, items, refresh, refreshing, refreshFailed, confirmedAt: firstPage?.receivedAt ?? 0, online };
}

export function useMarketplaceSections(enabled: boolean, section?: 'stores' | 'auctions') {
  const { online } = useDataState();
  const options = { enabled: enabled && online !== false, staleTime: 45_000,
    refetchInterval: 60_000, refetchOnReconnect: 'always' as const };
  const verified = useQuery({ ...options, enabled: options.enabled && section !== 'auctions', queryKey: [...publicKey, 'verified'],
    queryFn: ({ signal }) => api.verifiedStores(undefined, signal) });
  const auctions = useQuery({ ...options, enabled: options.enabled && section !== 'stores', queryKey: [...publicKey, 'auctions'],
    queryFn: ({ signal }) => api.auctions(signal) });
  return { verified, auctions, online };
}

export function useCampaign(position: CampaignPosition, enabled: boolean) {
  const { online } = useDataState();
  return useQuery({
    queryKey: [...publicKey, 'campaigns', position],
    enabled: enabled && online !== false, staleTime: 40_000,
    refetchInterval: 60_000, refetchOnReconnect: 'always',
    queryFn: ({ signal }) => api.campaigns(position, signal),
  });
}

export function useVerifiedDirectory() {
  return useInfiniteQuery({
    queryKey: [...publicKey, 'verified-directory'], initialPageParam: undefined as string | undefined,
    staleTime: 40_000, refetchOnReconnect: 'always',
    queryFn: ({ pageParam, signal }) => api.verifiedStores(pageParam, signal),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}
