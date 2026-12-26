import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { api } from '../../api/api';
import type { DirectoryType } from '../../api/marketplace';
import type { StoreSettings } from '../../api/store-owner';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppInput } from '../../components/AppInput';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';

const fields = [
  ['description', 'الوصف', 2000], ['location', 'وصف الموقع', 200], ['phone', 'رقم الهاتف', 32],
  ['email', 'البريد العام', 254], ['notificationEmail', 'بريد الإشعارات', 254],
] as const;

export function StoreSettingsScreen() {
  const { type } = useLocalSearchParams<{ type: string }>();
  const { state } = useAuth();
  const router = useRouter();
  return <AppScreen standalone>
    <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/market/my-store')} />
    <AppText variant="title">إعدادات النشاط</AppText>
    {state.kind === 'checking' ? <LoadingState /> : state.kind === 'authenticated' && (type === 'store' || type === 'family-production')
      ? <SettingsLoader key={state.user.id + type} userId={state.user.id} type={type} />
      : <AppText>يلزم تسجيل الدخول بحساب صاحب النشاط.</AppText>}
  </AppScreen>;
}

function SettingsLoader({ type, userId }: { type: DirectoryType; userId: string }) {
  const { session } = useAuth();
  const { online } = useDataState();
  const key = ['private', 'native', userId, 'store-owner', type];
  const profile = useQuery({ queryKey: [...key, 'profile'], enabled: online !== false,
    queryFn: ({ signal }) => session.read((token) => api.ownerStoreProfile(type, token, signal)) });
  const editable = profile.data?.capabilities.customization === true;
  const settings = useQuery({ queryKey: [...key, 'settings'], enabled: online !== false && editable,
    queryFn: ({ signal }) => session.read((token) => api.ownerStoreSettings(type, token, signal)) });
  if (profile.isError || settings.isError || online === false) return <ErrorState title="تعذّر تحميل الإعدادات"
    description="تحقق من الاتصال." onRetry={online === false ? undefined : () => {
      if (profile.isError) void profile.refetch(); else void settings.refetch();
    }} />;
  if (profile.isPending || (editable && settings.isPending)) return <LoadingState />;
  return editable && settings.data ? <SettingsEditor type={type} userId={userId} initial={settings.data}
    delivery={profile.data?.delivery === true} /> : <AppText>تخصيص النشاط غير متاح في الباقة الحالية.</AppText>;
}

function SettingsEditor({ type, userId, initial, delivery }: {
  type: DirectoryType; userId: string; initial: StoreSettings; delivery: boolean;
}) {
  const { session } = useAuth();
  const { online } = useDataState();
  const client = useQueryClient();
  const [base, setBase] = useState(initial);
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const active = useRef(false);
  const changes: Partial<StoreSettings> = Object.fromEntries(Object.entries(form).filter(([key, value]) => value !== base[key as keyof StoreSettings]));
  async function save() {
    if (active.current || online === false || !Object.keys(changes).length) return;
    active.current = true;
    setBusy(true);
    setFeedback('');
    try {
      const updated = await session.mutate((token, signal) => api.updateOwnerStoreSettings(type, changes, token, signal));
      setForm(updated);
      setBase(updated);
      client.setQueryData(['private', 'native', userId, 'store-owner', type, 'settings'], updated);
      setFeedback('حُفظت إعدادات النشاط.');
    } catch (error) { setFeedback(error instanceof Error ? error.message : 'تعذّر حفظ الإعدادات.'); }
    finally { active.current = false; setBusy(false); }
  }
  return <>
    {fields.map(([key, label, limit]) => <AppInput key={key} label={label} value={form[key]} maxLength={limit}
      multiline={key === 'description'} editable={!busy} onChangeText={(value) => setForm((current) => ({ ...current, [key]: value }))} />)}
    {(delivery || form.deliveryAvailable) && <AppButton label={form.deliveryAvailable ? 'التوصيل مفعّل' : 'التوصيل متوقف'}
      tone="secondary" disabled={busy} onPress={() => setForm({ ...form, deliveryAvailable: !form.deliveryAvailable })} />}
    {!!feedback && <AppText accessibilityRole="alert">{feedback}</AppText>}
    <AppButton label="حفظ الإعدادات" loading={busy} disabled={!Object.keys(changes).length || online === false} onPress={() => void save()} />
  </>;
}
