import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useRef } from 'react';
import { Platform } from 'react-native';
import { api } from '../../api/api';
import { decodeCampaignSession, type AdministrativeCampaign, type CampaignEvent, type CampaignPlacement } from '../../api/administrative-campaigns';
import { useAuth } from '../../auth/AuthProvider';
import { useDataState } from '../../data/DataProvider';
import { useScreenFocused } from '../../navigation/focus';
import { localPerformance } from '../../performance/local-profile';

let installation: Promise<string> | undefined;
let campaignSession: Promise<string> | undefined;
let nextPage = 0;
const started = Date.now().toString(36);

function getInstallation() {
  return installation ??= (async () => {
    const key = 'souqak-administrative-campaign-installation';
    const saved = await SecureStore.getItemAsync(key);
    if (saved) {
      try { return decodeCampaignSession({ id: saved }); }
      catch { await SecureStore.deleteItemAsync(key); }
    }
    const id = await api.administrativeCampaignSession();
    await SecureStore.setItemAsync(key, id);
    return id;
  })().catch((error) => { installation = undefined; throw error; });
}

function getCampaignSession() {
  return campaignSession ??= api.administrativeCampaignSession().catch((error) => {
    campaignSession = undefined;
    throw error;
  });
}

export function useAdministrativeCampaigns(placementKey: CampaignPlacement, enabled = true, target?: { categoryId?: string; cityId?: string; governorateId?: string }) {
  const { state, session } = useAuth();
  const { online } = useDataState();
  const focused = useScreenFocused();
  const page = useRef<string | null>(null);
  page.current ??= `native-${started}-${++nextPage}`;
  const user = state.kind === 'authenticated' ? state.user.id : null;
  const validId = (value?: string) => value && /^[a-f\d]{24}$/i.test(value) ? value : undefined;
  const categoryId = validId(target?.categoryId);
  const cityId = validId(target?.cityId);
  const governorateId = validId(target?.governorateId);
  const active = enabled && focused && online !== false && !localPerformance &&
    (state.kind === 'authenticated' || state.kind === 'guest') && (Platform.OS === 'android' || Platform.OS === 'ios');
  const query = useQuery({
    queryKey: [user ? 'private' : 'public', 'native', user, 'administrative-campaigns', placementKey, page.current, categoryId, cityId, governorateId],
    enabled: active,
    refetchInterval: 60_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const [installationId, sessionId] = await Promise.all([getInstallation(), getCampaignSession()]);
      const body = { placementKey, installationId, sessionId, categoryId, cityId, governorateId, os: Platform.OS as 'android' | 'ios', appVersion: Constants.expoConfig?.version ?? '0.1.0', pageViewId: `${sessionId}-${page.current}` };
      const campaigns = user ? await session.read((token) => api.administrativeCampaigns(body, token, signal)) : await api.administrativeCampaigns(body, undefined, signal);
      return { campaigns, sessionId, installationId };
    },
  });

  const sessionId = active ? query.data?.sessionId : undefined;
  const installationId = active ? query.data?.installationId : undefined;
  const event = useCallback(async (campaign: AdministrativeCampaign, eventType: CampaignEvent) => {
    if (!sessionId || campaign.expiresAt <= Date.now()) return false;
    const body = { sessionId, installationId, categoryId, eligibilityToken: campaign.token, eventId: `${sessionId}-${campaign.id}-${campaign.token.slice(-28)}-${eventType}`, eventType };
    return user ? session.read((token) => api.administrativeCampaignEvent(campaign.id, body, token)) : api.administrativeCampaignEvent(campaign.id, body);
  }, [categoryId, installationId, session, sessionId, user]);

  return { ready: query.isFetched, campaigns: !active || query.isError ? [] : (query.data?.campaigns ?? []).filter(({ expiresAt }) => expiresAt > Date.now()), event };
}
