import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { api } from '../../api/api';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';

const cartKey = (id: string) => ['private', 'native', id, 'store-cart'];

export function StoreCartScreen() {
  const { state } = useAuth();
  const router = useRouter();
  return <AppScreen standalone>
    <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/account')} />
    <AppText variant="title" accessibilityRole="header">سلة المتجر</AppText>
    {state.kind === 'checking' ? <LoadingState /> : state.kind === 'authenticated'
      ? <Cart key={state.user.id} userId={state.user.id} />
      : <AppButton label="سجّل الدخول لعرض السلة" onPress={() => router.push('/account')} />}
  </AppScreen>;
}

function Cart({ userId }: { userId: string }) {
  const { session } = useAuth();
  const client = useQueryClient();
  const { online } = useDataState();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const key = cartKey(userId);
  const query = useQuery({ queryKey: key, enabled: online !== false,
    queryFn: ({ signal }) => session.read((token) => api.storeCart(token, signal)) });
  async function change(id: string, operation: 'quantity' | 'remove', quantity: number) {
    if (active.current || online === false) return;
    active.current = true;
    setBusy(true);
    setMessage('');
    try {
      await session.mutate((token, signal) => api.changeStoreCart(id, operation, quantity, token, signal));
    } catch (error) { setMessage(error instanceof Error ? error.message : 'تعذّر تحديث السلة.'); }
    finally { await client.invalidateQueries({ queryKey: key }); setBusy(false); active.current = false; }
  }
  if (query.isError || online === false) return <ErrorState title="تعذّر تحميل السلة"
    description={query.error instanceof Error ? query.error.message : 'تحقق من الاتصال.'}
    onRetry={online !== false ? () => void query.refetch() : undefined} />;
  if (query.isPending) return <LoadingState />;
  const blocked = query.data.items.some((item) => item.unavailable);
  return <>
    {!!message && <AppText accessibilityRole="alert">{message}</AppText>}
    {!query.data.items.length && <AppText>السلة فارغة.</AppText>}
    {blocked && <AppText accessibilityRole="alert">تغيّر توفر منتجات السلة. أزل العناصر المتأثرة لإعادة حساب الإجمالي.</AppText>}
    {query.data.items.map((item) => <AppCard key={item.id}>
      <AppText variant="label">{item.title || 'منتج يحتاج مراجعة'}</AppText>
      <AppText>الكمية · {item.quantity}</AppText>
      {item.subtotal !== null && <AppText>{item.subtotal.toLocaleString('ar')} {query.data.currency}</AppText>}
      {!item.unavailable && <>
        <AppButton label="زيادة الكمية" tone="secondary" disabled={busy || item.quantity >= Number.MAX_SAFE_INTEGER}
          onPress={() => void change(item.id, 'quantity', item.quantity + 1)} />
        <AppButton label="تقليل الكمية" tone="secondary" disabled={busy || item.quantity <= 1}
          onPress={() => void change(item.id, 'quantity', item.quantity - 1)} />
      </>}
      <AppButton label="إزالة من السلة" tone="secondary" disabled={busy} onPress={() => void change(item.id, 'remove', 0)} />
    </AppCard>)}
    {!blocked && query.data.items.length > 0 && <AppText variant="subtitle">
      الإجمالي · {query.data.total.toLocaleString('ar')} {query.data.currency}
    </AppText>}
  </>;
}

export function AddStoreCartItem({ id }: { id: string }) {
  const { state, session } = useAuth();
  const { online } = useDataState();
  const router = useRouter();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const active = useRef(false);
  async function add() {
    if (state.kind !== 'authenticated') { router.push('/account'); return; }
    if (active.current || online === false) return;
    active.current = true;
    setBusy(true);
    setMessage('');
    try {
      await session.mutate((token, signal) => api.changeStoreCart(id, 'add', 1, token, signal));
      void client.invalidateQueries({ queryKey: cartKey(state.user.id) });
      setMessage('أُضيف المنتج إلى السلة.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'تعذّرت إضافة المنتج.'); }
    finally { setBusy(false); active.current = false; }
  }
  return <>
    <AppButton label="إضافة إلى السلة" icon="cart-outline" tone="secondary" loading={busy}
      disabled={online === false} onPress={() => void add()} />
    {!!message && <AppText accessibilityRole="alert">{message}</AppText>}
  </>;
}
