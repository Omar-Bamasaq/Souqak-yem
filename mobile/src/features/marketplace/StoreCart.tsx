import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Linking } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../../api/api';
import type { decodeCartOrder, decodeStoreCart } from '../../api/store-cart';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppScreen } from '../../components/AppScreen';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { prepareImage, type SelectedImage } from '../../storage/upload-images';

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
  const [order, setOrder] = useState<ReturnType<typeof decodeCartOrder> | null>(null);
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
    {order && <AppCard>
      <AppText variant="subtitle">تم إرسال الطلب</AppText>
      <AppText>رقم الطلب · {order.id}</AppText>
      <AppText>الإجمالي · {order.total.toLocaleString('ar')} {order.currency}</AppText>
    </AppCard>}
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
    {!blocked && query.data.items.length > 0 && <Checkout cart={query.data} userId={userId} busy={busy}
      lock={setBusy} active={active} completed={setOrder} />}
  </>;
}

function Checkout({ cart, userId, busy, lock, active, completed }: {
  cart: ReturnType<typeof decodeStoreCart>; userId: string; busy: boolean;
  lock: (value: boolean) => void; active: { current: boolean };
  completed: (order: ReturnType<typeof decodeCartOrder>) => void;
}) {
  const { session } = useAuth();
  const client = useQueryClient();
  const [accountId, setAccountId] = useState('');
  const [receipt, setReceipt] = useState<SelectedImage | null>(null);
  const [error, setError] = useState('');
  const attempt = useRef<{ fingerprint: string; id: string } | null>(null);
  const currency = ['YER_ADEN', 'YER_SANAA'].includes(cart.currency) ? 'YER' : cart.currency;
  const accounts = cart.accounts.filter((account) => account.currency === currency);
  const account = accounts.find(({ id }) => id === accountId);

  async function pickReceipt() {
    if (active.current) return;
    active.current = true;
    lock(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
      if (!result.canceled) setReceipt(result.assets[0]);
    } catch { setError('تعذّر فتح صورة السند.'); }
    finally { active.current = false; lock(false); }
  }

  async function submit() {
    if (active.current || !cart.checkoutId || (cart.accounts.length > 0 && (!account || !receipt))) return;
    active.current = true;
    lock(true);
    setError('');
    const fingerprint = JSON.stringify([cart.items, cart.total, cart.currency, accountId, receipt?.uri]);
    if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, id: cart.checkoutId };
    try {
      const form = new FormData();
      form.append('storeId', cart.storeId);
      form.append('expectedTotal', String(cart.total));
      form.append('expectedCurrency', cart.currency);
      form.append('expectedItems', cart.items.map(({ id, quantity, unitPrice }) => `${id}:${quantity}:${unitPrice}`).sort().join(','));
      if (account) form.append('bankAccountId', account.id);
      if (receipt) {
        const image = await prepareImage(receipt);
        form.append('paymentReceipt', { uri: image.uri, name: 'receipt.jpg', type: 'image/jpeg' } as unknown as Blob);
      }
      const id = attempt.current.id;
      const order = await session.mutate((token, signal) => api.checkoutStoreCart(id, form, token, signal));
      attempt.current = null;
      completed(order);
      await client.invalidateQueries({ queryKey: cartKey(userId) });
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'تعذّر إرسال الطلب.'); }
    finally { active.current = false; lock(false); }
  }

  const message = [
    'السلام عليكم، أريد طلب المنتجات التالية:', 'المتجر: ' + cart.storeName,
    ...cart.items.map((item, index) => `${index + 1}. ${item.title} × ${item.quantity} — ${(item.subtotal ?? 0).toLocaleString('ar')} ${cart.currency}`),
    'الإجمالي: ' + cart.total.toLocaleString('ar') + ' ' + cart.currency,
    ...(cart.storeSlug ? ['رابط المتجر: https://souqak-yem.com/store/' + encodeURIComponent(cart.storeSlug)] : []),
  ].join('\n');
  return <AppCard>
    {cart.whatsapp.map((phone, index) => <AppButton key={phone} tone="secondary" icon="logo-whatsapp"
      label={cart.whatsapp.length > 1 ? `إرسال السلة عبر واتساب ${index + 1}` : 'إرسال السلة عبر واتساب'}
      disabled={busy} onPress={() => void Linking.openURL(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`)
        .catch(() => Alert.alert('تعذّر فتح واتساب'))} />)}
    {cart.checkoutId && <>
      {cart.accounts.length > 0 && (accounts.length ? <>
        <AppOptionPicker label="حساب التحويل" options={accounts.map(({ id, bank, number }) => ({ id, name: bank + ' · ' + number }))}
          value={accountId} disabled={busy} allowEmpty={false} change={setAccountId} />
        {account && <>
          <AppText>{account.holder} · {account.number}</AppText>
          <AppButton label={receipt ? 'استبدال صورة السند' : 'اختيار صورة سند التحويل'} tone="secondary"
            disabled={busy} onPress={() => void pickReceipt()} />
        </>}
      </> : <AppText>لا يوجد حساب بنكي للمتجر بعملة هذا الطلب.</AppText>)}
      <AppButton label="إرسال الطلب" disabled={busy || (cart.accounts.length > 0 && (!account || !receipt))}
        onPress={() => Alert.alert('تأكيد الطلب', 'إرسال الطلب إلى المتجر؟', [
          { text: 'رجوع', style: 'cancel' }, { text: 'إرسال الطلب', onPress: () => void submit() },
        ])} />
    </>}
    {!!error && <AppText accessibilityRole="alert">{error}</AppText>}
  </AppCard>;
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
