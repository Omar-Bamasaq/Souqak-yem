import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useRef } from 'react';
import { Platform } from 'react-native';
import { api } from '../../api/api';
import { decodeCampaignSession, type AdministrativeCampaign, type CampaignEvent, type CampaignPlacement } from '../../api/administrative-campaigns';
import { useAuth } from '../../auth/AuthProvider';
import { useScreenFocused } from '../../navigation/focus';
import { localPerformance } from '../../performance/local-profile';

let installation: Promise<string> | undefined;
let nextPage = 0;
const started = Date.now().toString(36);

function getInstallation() {
  return installation ??= (async () => {
    const key = 'souqak-administrative-campaign-installation';
    const saved = await SecureStore.getItemAsync(key);
    if (saved) return decodeCampaignSession({ id: saved });
    const id = await api.administrativeCampaignSession();
    await SecureStore.setItemAsync(key, id);
    return id;
  })().catch((error) => { installation = undefined; throw error; });
}

export function useAdministrativeCampaigns(placementKey: CampaignPlacement, enabled = true) {
  const { state, session } = useAuth();
  const focused = useScreenFocused();
  const page = useRef<string | null>(null);
  page.current ??= `native-${started}-${++nextPage}`;
  const user = state.kind === 'authenticated' ? state.user.id : null;
  const query = useQuery({
    queryKey: [user ? 'private' : 'public', 'native', user, 'administrative-campaigns', placementKey, page.current],
    enabled: enabled && focused && !localPerformance && (state.kind === 'authenticated' || state.kind === 'guest') && (Platform.OS === 'android' || Platform.OS === 'ios'),
    refetchInterval: 60_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const sessionId = await getInstallation();
      const body = { placementKey, sessionId, os: Platform.OS as 'android' | 'ios', appVersion: Constants.expoConfig?.version ?? '0.1.0', pageViewId: `${sessionId}-${page.current}` };
      const campaigns = user ? await session.read((token) => api.administrativeCampaigns(body, token, signal)) : await api.administrativeCampaigns(body, undefined, signal);
      return { campaigns, sessionId };
    },
  });

  const sessionId = query.data?.sessionId;
  const event = useCallback(async (campaign: AdministrativeCampaign, eventType: CampaignEvent) => {
    if (!sessionId || campaign.expiresAt <= Date.now()) return false;
    const body = { sessionId, eligibilityToken: campaign.token, eventId: `${sessionId}-${page.current}-${campaign.id}-${eventType}`, eventType };
    return user ? session.read((token) => api.administrativeCampaignEvent(campaign.id, body, token)) : api.administrativeCampaignEvent(campaign.id, body);
  }, [session, sessionId, user]);

  return { campaigns: query.isError ? [] : (query.data?.campaigns ?? []).filter(({ expiresAt }) => expiresAt > Date.now()), event };
}
