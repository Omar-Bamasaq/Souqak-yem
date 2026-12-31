import { AppSubpageHeading } from '../../components/AppSubpageHeading';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Image, Linking, View } from 'react-native';
import { api } from '../../api/api';
import { isPublicId, type DirectoryType } from '../../api/marketplace';
import type { OrderTransition } from '../../api/store-orders';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppModal } from '../../components/AppModal';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { displayDate as date, displayMoney as money, displayNumber } from '../../design/display-format';
import { AppNavRow } from '../../components/AppNavRow';
import { space } from '../../design/tokens';

const labels: Record<string, string> = { new: 'جديد', processing: 'قيد التجهيز', completed: 'مكتمل', cancelled: 'ملغي' };
const actions: Record<OrderTransition, string> = { processing: 'بدء التجهيز', completed: 'إكمال الطلب', cancelled: 'إلغاء الطلب' };
const transitions: Record<string, OrderTransition[]> = { new: ['processing', 'cancelled'], processing: ['completed', 'cancelled'] };
const options = Object.entries(labels).map(([id, name]) => ({ id, name }));
const key = (userId: string, type: DirectoryType) => ['private', 'native', userId, 'store-owner', type] as const;
const ref = (id: string) => '#' + id.slice(-8).toUpperCase();
export function StoreOrdersScreen() {
  const { type, id, status } = useLocalSearchParams<{ type?: string; id?: string; status?: string }>();
  const { state } = useAuth();
  const router = useRouter();
  const activity = type === 'store' || type === 'family-production' ? type : null;
  return <AppScreen standalone>
    <AppSubpageHeading fallback="/market/my-store" title={id ? 'تفاصيل الطلب' : 'الطلبات'} />
    {state.kind === 'checking' ? <LoadingState /> : state.kind === 'authenticated' && activity
      ? isPublicId(id) ? <OrderDetail key={state.user.id + id} userId={state.user.id} type={activity} id={id} />
        : !id ? <OrderList key={state.user.id + activity} userId={state.user.id} type={activity}
            initialStatus={status && Object.hasOwn(labels, status) ? status : ''} /> : <AppText>الطلب غير متاح.</AppText>
      : <AppText>سجّل الدخول إلى حساب صاحب النشاط لعرض الطلبات.</AppText>}
  </AppScreen>;
}

function OrderList({ userId, type, initialStatus }: { userId: string; type: DirectoryType; initialStatus: string }) {
  const router = useRouter();
  const { session } = useAuth();
  const client = useQueryClient();
  const { online } = useDataState();
  const [status, setStatus] = useState(initialStatus);
  const [draft, setDraft] = useState('');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const notificationsRead = useRef(false);
  const result = useQuery({ queryKey: [...key(userId, type), 'orders', page, status, term], enabled: online !== false,
    queryFn: ({ signal }) => session.read((token) => api.ownerOrders(type, page, status, term, token, signal)) });
  useEffect(() => {
    if (online === false || !result.data?.notifications || !result.data.unread || notificationsRead.current) return;
    notificationsRead.current = true;
    void session.mutate((token, signal) => api.readOwnerOrderNotifications(type, token, signal))
      .then(() => client.invalidateQueries({ queryKey: ['private', 'native', userId, 'notifications'] }))
      .catch(() => { notificationsRead.current = false; });
  }, [client, online, result.data, session, type, userId]);
  function search() {
    setTerm(draft.trim());
    setPage(1);
  }
  return <>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <View style={{ flex: 1 }}><AppInput label="ابحث باسم العميل أو رقم الطلب" value={draft}
        onChangeText={setDraft} maxLength={100} onSubmitEditing={search} /></View>
      <AppButton layout="icon" tone="secondary" label="بحث" icon="search-outline" onPress={search} />
    </View>
    <AppOptionPicker label="حالة الطلب" options={options} value={status}
      change={(value) => { setStatus(value); setPage(1); }} />
    {!!(draft || term || status) && <AppNavRow action label="مسح البحث والفلاتر" icon="close-outline"
      onPress={() => { setDraft(''); setTerm(''); setStatus(''); setPage(1); }} />}
    {result.isError || online === false ? <ErrorState title="تعذّر تحميل الطلبات"
      description={result.error instanceof Error ? result.error.message : 'تحقق من الاتصال.'}
      onRetry={online !== false ? () => void result.refetch() : undefined} />
      : result.isPending ? <LoadingState /> : <>
        <AppText>{displayNumber(result.data.total)} نتيجة</AppText>
        {!result.data.items.length && <AppText>لا توجد طلبات مطابقة.</AppText>}
        {result.data.items.map((order) => <AppCard key={order.id}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: space.sm }}>
            <AppText variant="label">{order.buyer || 'عميل'}</AppText>
            <AppText variant="caption">{labels[order.status] ?? 'حالة غير معروفة'}</AppText>
          </View>
          <AppText variant="subtitle">{money(order.total, order.currency)}</AppText>
          <AppText variant="caption">{date(order.createdAt)}</AppText>
          <AppNavRow label="تفاصيل الطلب" icon="receipt-outline"
            onPress={() => router.push({ pathname: '/market/store-orders', params: { type, id: order.id } })} />
        </AppCard>)}
        {result.data.pages > 1 && <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <AppButton label="السابق" tone="secondary" disabled={page <= 1} onPress={() => setPage(page - 1)} />
          <AppText>{page} / {result.data.pages}</AppText>
          <AppButton label="التالي" tone="secondary" disabled={page >= result.data.pages} onPress={() => setPage(page + 1)} />
        </View>}
      </>}
  </>;
}

function OrderDetail({ userId, type, id }: { userId: string; type: DirectoryType; id: string }) {
  const { online } = useDataState();
  const { session } = useAuth();
  const client = useQueryClient();
  const [message, setMessage] = useState('');
  const [working, setWorking] = useState(false);
  const [preview, setPreview] = useState(false);
  const active = useRef(false);
  const root = key(userId, type);
  const queryKey = [...root, 'order', id];
  const query = useQuery({ queryKey, enabled: online !== false,
    queryFn: ({ signal }) => session.read((token) => api.ownerOrder(type, id, token, signal)) });
  async function update(status: OrderTransition) {
    if (online === false || active.current || query.isError || query.isFetching) return;
    active.current = true;
    setWorking(true);
    setMessage('');
    try {
      const updated = await session.mutate((token, signal) => api.changeOwnerOrderStatus(type, id, status, token, signal));
      client.setQueryData(queryKey, updated);
      void client.invalidateQueries({ queryKey: [...root, 'orders'] });
      void client.invalidateQueries({ queryKey: [...root, 'overview'] });
      setMessage('تم تحديث حالة الطلب.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'تعذّر تحديث الطلب.');
      await query.refetch();
    } finally { active.current = false; setWorking(false); }
  }
  const order = query.data;
  if (!order) return query.isError || online === false ? <ErrorState title="تعذّر تحميل الطلب"
    description={query.error instanceof Error ? query.error.message : 'تحقق من الاتصال.'}
    onRetry={online !== false ? () => void query.refetch() : undefined} /> : <LoadingState />;
  const phone = /^\+?[0-9 ()-]{7,24}$/.test(order.phone) ? order.phone.replace(/[^+\d]/g, '') : '';
  return <>
    {!!message && <AppText accessibilityRole="alert">{message}</AppText>}
    {query.isError && <ErrorState title="تعذّر تحديث بيانات الطلب"
      description="أعد تحميل حالة الطلب قبل تنفيذ إجراء جديد."
      onRetry={online !== false ? () => void query.refetch() : undefined} />}
    <AppCard>
      <AppText variant="label">{labels[order.status] ?? order.status} · {money(order.total, order.currency)}</AppText>
      <AppText>{ref(id)} · {date(order.createdAt)}</AppText>
      {transitions[order.status]?.map((status) => <AppButton key={status} label={actions[status]}
        disabled={working || online === false || query.isFetching || query.isError}
        tone={status === 'cancelled' ? 'secondary' : 'primary'} onPress={() => status === 'cancelled'
          ? Alert.alert('إلغاء الطلب', 'تُعاد كميات المنتجات المتتبعة إلى المخزون عند إلغاء الطلب.', [
              { text: 'رجوع', style: 'cancel' }, { text: 'إلغاء الطلب', style: 'destructive', onPress: () => void update(status) },
            ]) : void update(status)} />)}
    </AppCard>
    <AppCard>
      <AppText variant="subtitle">العميل</AppText>
      <AppText>{order.buyer || 'الاسم غير متاح'}</AppText>
      {!!phone && <AppButton label={'اتصال ' + phone} tone="secondary"
        onPress={() => void Linking.openURL('tel:' + phone).catch(() => Alert.alert('تعذّر فتح الاتصال'))} />}
    </AppCard>
    <AppCard>
      <AppText variant="subtitle">المنتجات</AppText>
      {order.items.map((item, index) => <View key={index} style={{ gap: space.xs }}>
        <AppText variant="label">{item.title}</AppText>
        <AppText>الكمية {item.quantity ?? '—'}{item.delivery ? ' · التوصيل متاح' : ''}</AppText>
        <AppText>{money(item.total, item.currency)}</AppText>
      </View>)}
    </AppCard>
    <AppCard>
      <AppText variant="subtitle">الدفع</AppText>
      {order.payment ? <>
        <AppText>البنك · {order.payment.bank || '—'}</AppText>
        <AppText>صاحب الحساب · {order.payment.holder || '—'}</AppText>
        <AppText>رقم الحساب · {order.payment.account || '—'}</AppText>
        <AppText>تاريخ إرسال السند · {date(order.payment.sentAt) || '—'}</AppText>
        <AppButton label="عرض سند التحويل" tone="secondary" disabled={online === false} onPress={() => setPreview(true)} />
      </> : <AppText>لا يوجد سند تحويل مرفق بهذا الطلب.</AppText>}
    </AppCard>
    {(order.company || order.tracking) && <AppCard><AppText variant="subtitle">التوصيل</AppText>
      <AppText>شركة الشحن · {order.company || '—'}</AppText><AppText>رقم التتبع · {order.tracking || '—'}</AppText></AppCard>}
    {preview && <ReceiptPreview userId={userId} type={type} id={id} close={() => setPreview(false)} />}
  </>;
}

function ReceiptPreview({ userId, type, id, close }: { userId: string; type: DirectoryType; id: string; close: () => void }) {
  const { session } = useAuth();
  const query = useQuery({ queryKey: [...key(userId, type), 'receipt', id], retry: false, gcTime: 0,
    queryFn: ({ signal }) => session.read((token) => api.ownerOrderReceipt(type, id, token, signal)) });
  return <AppModal open title="سند تحويل الطلب" onClose={close}>
    {query.data ? <Image source={{ uri: query.data }} style={{ width: '100%', height: 320 }} resizeMode="contain"
      accessible accessibilityLabel="سند التحويل" /> : query.isPending ? <LoadingState />
      : <ErrorState title="السند غير متاح" description="تحقق من الاتصال ثم أعد المحاولة." onRetry={() => void query.refetch()} />}
  </AppModal>;
}
