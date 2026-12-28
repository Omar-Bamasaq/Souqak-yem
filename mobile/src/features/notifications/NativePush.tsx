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

const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
const supported = typeof projectId === 'string' && (Platform.OS === 'android' || Platform.OS === 'ios');

export function NativePushResponse() {
  const router = useRouter();
  const { state } = useAuth();
  useEffect(() => {
    if (!supported || state.kind !== 'authenticated') return;
    let active = true;
    function open(response: Notifications.NotificationResponse | null) {
      if (!active || response?.notification.request.content.data?.destination !== 'notifications') return;
      void Notifications.clearLastNotificationResponseAsync().catch(() => {});
      router.push('/market/notifications');
    }
    const listener = Notifications.addNotificationResponseReceivedListener(open);
    void Notifications.getLastNotificationResponseAsync().then(open).catch(() => {});
    return () => { active = false; listener.remove(); };
  }, [router, state.kind]);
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
  if (!active || !config.isSuccess || !config.data) return null;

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
        const registered = await session.mutate((token, signal) => api.registerNativePush(device.data, Platform.OS as 'android' | 'ios', token, signal));
        setNotice(registered ? 'فُعّلت إشعارات هذا الجهاز.' : 'تعذّر تفعيل إشعارات الجهاز.');
      } else {
        const disabled = await session.mutate((token, signal) => api.unregisterNativePush(token, signal));
        setNotice(disabled ? 'أوقفت إشعارات هذا الجهاز.' : 'تعذّر إيقاف إشعارات الجهاز.');
      }
    } catch { setNotice('تعذّر تحديث إعداد إشعارات الجهاز.'); }
    finally { lock.current = false; setBusy(false); }
  }

  return <AppCard>
    <AppButton label="تفعيل إشعارات هذا الجهاز" onPress={() => void change(true)} disabled={busy} />
    <AppButton label="إيقاف إشعارات هذا الجهاز" tone="secondary" onPress={() => void change(false)} disabled={busy} />
    {!!notice && <AppText accessibilityRole="alert">{notice}</AppText>}
  </AppCard>;
}
