import { View } from 'react-native';
import { displayMoney, displayNumber } from '../../design/display-format';
import { space } from '../../design/tokens';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { api } from '../../api/api';
import type { DirectoryType } from '../../api/marketplace';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppScreen } from '../../components/AppScreen';
import { AppSubpageHeading } from '../../components/AppSubpageHeading';
import { AppText } from '../../components/AppText';
import { Badge } from '../../components/Badge';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';

const features = {
  orders: 'الطلبات', inventory: 'المخزون', discounts: 'الخصومات', analytics: 'الإحصائيات',
  pwa: 'تطبيق المتجر', customization: 'تعديل البيانات', delivery: 'التوصيل', notifications: 'الإشعارات',
};
const dateLabel = (value: string) => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleDateString('ar') : '—';
const mimes: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  png: 'image/png', webp: 'image/webp' };

export function StoreSubscriptionScreen() {
  const { state } = useAuth();
  const { type } = useLocalSearchParams<{ type?: string }>();
  const title = type === 'family-production' ? 'اشتراك الأسرة المنتجة' : type === 'store' ? 'اشتراك المتجر' : 'الاشتراك';
  return <AppScreen standalone header={<AppSubpageHeading title={title} fallback="/market/my-store" />}>
    {state.kind === 'checking' ? <LoadingState /> : state.kind === 'authenticated' && (type === 'store' || type === 'family-production')
      ? <Subscription key={state.user.id + type} type={type} userId={state.user.id} />
      : <AppText>سجّل الدخول بحساب صاحب النشاط لعرض الاشتراك.</AppText>}
  </AppScreen>;
}

function Subscription({ type, userId }: { type: DirectoryType; userId: string }) {
  const { session } = useAuth();
  const { online } = useDataState();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [planId, setPlanId] = useState('');
  const [document, setDocument] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [picking, setPicking] = useState(false);
  const [message, setMessage] = useState('');
  const operation = useRef(false);
  const eligible = online !== false;
  const root = ['private', 'native', userId, 'store-owner', type];
  const profile = useQuery({ queryKey: [...root, 'profile'], enabled: eligible,
    queryFn: ({ signal }) => session.read((token) => api.ownerStoreProfile(type, token, signal)) });
  const plans = useQuery({ queryKey: ['public', api.origin, 'renewal-plans', type], enabled: eligible && open,
    queryFn: ({ signal }) => api.storeRenewalPlans(type, signal) });
  const selected = plans.data?.find((plan) => plan.id === planId) ?? plans.data?.[0];
  const store = profile.data;
  async function choose() {
    if (picking || operation.current) return;
    setPicking(true);
    setMessage('');
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: Object.values(mimes), multiple: false, copyToCacheDirectory: true });
      if (result.canceled) return;
      const asset = result.assets[0];
      const extension = asset.name.split('.').at(-1)?.toLowerCase() ?? '';
      const mime = mimes[extension];
      if (!mime || (asset.size !== undefined && asset.size > 4 * 1024 * 1024)) {
        setMessage('اختر صورة أو ملف PDF لا يتجاوز ٤ ميغابايت.');
        return;
      }
      setDocument({ uri: asset.uri, name: 'receipt.' + extension, type: mime });
    } catch { setMessage('تعذّر فتح ملف السند.'); }
    finally { setPicking(false); }
  }
  async function renew() {
    if (operation.current || picking || !eligible || !selected || store?.renewalPending ||
        (selected.price > 0 && !document)) return;
    operation.current = true;
    setSaving(true);
    setMessage('');
    try {
      const form = new FormData();
      form.append('storeType', type);
      form.append('planId', selected.id);
      if (document) form.append('paymentReceipt', document as unknown as Blob);
      await session.mutate((token, signal) => api.requestStoreRenewal(type, form, token, signal));
      setOpen(false);
      setDocument(null);
      setMessage('أُرسل طلب التجديد للمراجعة.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'تعذّر إرسال طلب التجديد.'); }
    finally {
      await client.invalidateQueries({ queryKey: root });
      setSaving(false);
      operation.current = false;
    }
  }
  if (!eligible || profile.isError) return <ErrorState title="تعذّر تحميل الاشتراك" description="تحقق من الاتصال."
    onRetry={eligible ? () => void profile.refetch() : undefined} />;
  if (profile.isPending) return <LoadingState />;
  if (!store) return <AppText>لا يوجد نشاط مرتبط بهذا الحساب.</AppText>;
  const subscription = store.subscription;
  const canRenew = subscription?.status === 'active' || subscription?.status === 'expired';
  return <>
    {!!message && <AppText accessibilityRole="alert">{message}</AppText>}
    <AppCard>
      <AppText variant="subtitle" accessibilityRole="header">{store.name}</AppText>
      {subscription ? <>
        <Badge label={subscription.status === 'active' ? 'اشتراك نشط' : subscription.status === 'expired' ? 'اشتراك منتهٍ' : 'اشتراك غير نشط'}
          tone={subscription.status === 'active' ? 'success' : 'warning'} />
        <AppText variant="label">الخطة · {subscription.name || '—'}</AppText>
        <AppText>البداية · {dateLabel(subscription.start)}</AppText>
        <AppText variant="label">الانتهاء · {dateLabel(subscription.end)}</AppText>
      </> : <AppText>لا يوجد اشتراك مسجل.</AppText>}
      {store.renewalPending ? <Badge label="طلب تجديد قيد المراجعة" tone="warning" /> :
        canRenew && !open && <AppButton label="تجديد أو تغيير الباقة" onPress={() => { setOpen(true); setMessage(''); }} />}
      {open && canRenew && !store.renewalPending && <>
        {plans.isPending ? <LoadingState /> : plans.isError ? <ErrorState title="تعذّر تحميل الباقات" description="أعد المحاولة."
          onRetry={() => void plans.refetch()} /> : selected ? <>
          <AppOptionPicker label="باقة التجديد" allowEmpty={false} value={selected.id} disabled={saving || picking}
            options={(plans.data ?? []).map((plan) => ({ id: plan.id,
              name: `${plan.name} · ${displayMoney(plan.price, plan.currency)}${plan.duration ? ` · ${displayNumber(plan.duration)} يومًا` : ''}` }))}
            change={(id) => { setPlanId(id); setDocument(null); setMessage(''); }} />
          <AppButton label={document ? 'استبدال سند الدفع' : 'اختيار سند الدفع'} tone="secondary" loading={picking}
            disabled={saving} onPress={() => void choose()} />
          {!!document && <AppText>أُرفق السند.</AppText>}
          <AppButton label="إرسال طلب التجديد" loading={saving} disabled={picking || (selected.price > 0 && !document)}
            onPress={() => void renew()} />
        </> : <AppText>لا توجد باقات تجديد متاحة.</AppText>}
        <AppButton label="إلغاء" tone="secondary" disabled={saving || picking}
          onPress={() => { setOpen(false); setDocument(null); setMessage(''); }} />
      </>}
    </AppCard>
    <AppCard>
      <AppText variant="subtitle">مزايا الباقة</AppText>
      {Object.entries(features).map(([key, label]) =>
        <View key={key} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm }}>
          <AppText style={{ flex: 1 }}>{label}</AppText>
          <Badge label={store.capabilities[key] ? 'متاحة' : 'غير متاحة'}
            tone={store.capabilities[key] ? 'success' : 'info'} />
        </View>)}
    </AppCard>
  </>;
}
