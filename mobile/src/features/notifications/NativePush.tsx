import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { api } from '../../api/api';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppText } from '../../components/AppText';
import { useDataState } from '../../data/DataProvider';
import { useScreenFocused } from '../../navigation/focus';
import { campaignDestination } from '../marketplace/campaignDestination';

const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
const supported = typeof projectId === 'string' && (Platform.OS === 'android' || Platform.OS === 'ios');

export function NativePushResponse() {
  const router = useRouter();
  const { state, session } = useAuth();
  useEffect(() => {
    if (!supported || state.kind !== 'authenticated') return;
    let active = true;
    function open(response: Notifications.NotificationResponse | null) {
      if (!active || response?.notification.request.content.data?.destination !== 'notifications') return;
      const { campaignPush: campaign, url } = response.notification.request.content.data;
      const jobId = campaign && typeof campaign === 'object' && 'jobId' in campaign ? campaign.jobId : undefined;
      if (typeof jobId === 'string' && /^[a-f\d]{24}$/i.test(jobId)) {
        void session.read((token) => api.nativeCampaignPushClick(jobId, token)).catch(() => {});
      }
      void Notifications.clearLastNotificationResponseAsync().catch(() => {});
      router.push(campaign ? campaignDestination(url) ?? '/market/notifications' : '/market/notifications');
    }
    const listener = Notifications.addNotificationResponseReceivedListener(open);
    void Notifications.getLastNotificationResponseAsync().then(open).catch(() => {});
    return () => { active = false; listener.remove(); };
  }, [router, session, state.kind]);
  return null;
}

export function NativePushPreferences({ userId }: { userId: string }) {
  const { session } = useAuth();
  const { online } = useDataState();
  const focused = useScreenFocused();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const active = supported && focused && online !== false;
  const config = useQuery({ queryKey: ['private', 'native', userId, 'push-config'], enabled: active,
    queryFn: ({ signal }) => session.read((token) => api.nativePushConfig(token, signal)),
    refetchInterval: active ? 60_000 : false, retry: false });
  if (!active || !config.isSuccess || (!config.data.available && !config.data.campaignConsent)) return null;

  async function changeCampaignConsent(enabled: boolean) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice('');
    try {
      const confirmed = await session.mutate((token, signal) => api.nativeCampaignPushConsent(enabled, token, signal));
      if (!confirmed) throw new Error('Unexpected consent response');
      await config.refetch();
      setNotice(enabled ? 'تم تفعيل موافقتك على إشعارات الحملات في التطبيق.' : 'أوقفت إشعارات الحملات في التطبيق.');
    } catch { setNotice('تعذر تحديث الموافقة. حاول مرة أخرى.'); }
    finally { lock.current = false; setBusy(false); }
  }

  async function change(enable: boolean) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice('');
    try {
      if (enable) {
        if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('souqak-notifications', {
          name: 'إشعارات سوقك', importance: Notifications.AndroidImportance.DEFAULT,
        });
        const current = await Notifications.getPermissionsAsync();
        const permission = current.granted ? current : await Notifications.requestPermissionsAsync();
        if (!permission.granted) { setNotice('يلزم السماح بإشعارات سوقك من إعدادات الهاتف.'); return; }
        const device = await Notifications.getExpoPushTokenAsync({ projectId });
        const registered = await session.mutate((token, signal) => api.registerNativePush(device.data, Platform.OS as 'android' | 'ios', token, signal, Constants.expoConfig?.version));
        setNotice(registered ? 'فُعّلت إشعارات هذا الجهاز.' : 'تعذّر تفعيل إشعارات الجهاز.');
      } else {
        const disabled = await session.mutate((token, signal) => api.unregisterNativePush(token, signal));
        setNotice(disabled ? 'أوقفت إشعارات هذا الجهاز.' : 'تعذّر إيقاف إشعارات الجهاز.');
      }
    } catch { setNotice('تعذّر تحديث إعداد إشعارات الجهاز.'); }
    finally { lock.current = false; setBusy(false); }
  }

  return <AppCard>
    {config.data.available && <AppButton label="تفعيل إشعارات هذا الجهاز" onPress={() => void change(true)} disabled={busy} />}
    {config.data.available && <AppButton label="إيقاف إشعارات هذا الجهاز" tone="secondary" onPress={() => void change(false)} disabled={busy} />}
    <AppButton label={config.data.campaignConsent ? 'إيقاف إشعارات الحملات في التطبيق' : 'السماح بإشعارات الحملات في التطبيق'}
      tone="secondary" disabled={busy} onPress={() => void changeCampaignConsent(!config.data.campaignConsent)} />
    {!!notice && <AppText accessibilityRole="alert">{notice}</AppText>}
  </AppCard>;
}
