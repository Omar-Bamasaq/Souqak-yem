import { currencyName } from '../../design/display-format';
import { AppSubpageHeading } from '../../components/AppSubpageHeading';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { Alert, Image } from 'react-native';
import { api } from '../../api/api';
import { amount, label, records } from '../../api/commerce';
import { asRecord } from '../../api/contracts';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppModal } from '../../components/AppModal';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppScreen } from '../../components/AppScreen';
import { AppSegmented } from '../../components/AppSegmented';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { appendImages, type SelectedImage } from '../../storage/upload-images';
import { SecurePdfPreview } from './SecurePdfPreview';

type Row = Record<string, unknown>;
type Action = Parameters<typeof api.actOnSecureOrder>[1];
type Receipt = { file: DocumentPicker.DocumentPickerAsset; reference: string };
const currencies = ['YER', 'YER_ADEN', 'YER_SANAA', 'SAR', 'USD'].map((id) => ({ id, name: currencyName(id) }));
const statusNames: Record<string, string> = { PENDING_SELLER_APPROVAL: 'بانتظار موافقة البائع', AWAITING_PAYMENT: 'بانتظار الدفع',
  AWAITING_PAYMENT_CONFIRMATION: 'الدفع قيد المراجعة', PAID_CONFIRMED: 'تم تأكيد الدفع', SHIPPED: 'تم الشحن', DELIVERED: 'تم الاستلام',
  COMPLETED: 'مكتمل', DISPUTED: 'نزاع مفتوح', CANCELLED: 'ملغى' };
const idOf = (value: unknown) => label(asRecord(value)?._id ?? value);
const rows = (value: unknown) => Array.isArray(value) ? records(value) : [];
const receiptTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export function SecurePurchase({ ad }: { ad: { id: string; price: number | null; currency: string | null } }) {
  const router = useRouter();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ price: String(ad.price ?? ''), currency: ad.currency ?? 'YER', shippingPayer: 'buyer', shippingFee: '', shippingCurrency: ad.currency ?? 'YER', notes: '' });
  async function submit() {
    if (active.current || !terms || online === false || state.kind !== 'authenticated') return;
    active.current = true;
    setBusy(true);
    setError('');
    const slot = `secure.order.${state.user.id}.${ad.id}`;
    try {
      let idempotencyKey = await SecureStore.getItemAsync(slot);
      if (!idempotencyKey) {
        idempotencyKey = `native-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
        await SecureStore.setItemAsync(slot, idempotencyKey);
      }
      const order = await session.mutate((token, signal) => api.createSecureOrder({ adId: ad.id, finalPrice: Number(form.price), currency: form.currency,
        shippingPayer: form.shippingPayer, shippingFee: form.shippingPayer === 'buyer' ? Number(form.shippingFee) : 0,
        shippingCurrency: form.shippingPayer === 'buyer' ? form.shippingCurrency : form.currency,
        notes: form.notes, agreedTerms: true, idempotencyKey }, token, signal));
      await SecureStore.deleteItemAsync(slot);
      setOpen(false);
      router.push({ pathname: '/market/secure-orders', params: { order: label(order._id) } });
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'تعذر إرسال طلب الشراء.'); }
    finally { active.current = false; setBusy(false); }
  }
  return <>
    <AppButton label="شراء آمن" disabled={online === false} onPress={() => state.kind === 'authenticated' ? setOpen(true) : router.push('/account')} />
    <AppModal open={open && state.kind === 'authenticated' && online !== false} title="طلب شراء آمن" onClose={() => { if (!active.current) setOpen(false); }}>
      <AppInput label="السعر المتفق عليه" value={form.price} onChangeText={(price) => setForm({ ...form, price })} />
      <AppOptionPicker label="العملة" value={form.currency} allowEmpty={false} options={currencies} change={(currency) => setForm({ ...form, currency })} />
      <AppOptionPicker label="طرف دفع الشحن" value={form.shippingPayer} allowEmpty={false} options={[{ id: 'buyer', name: 'المشتري' }, { id: 'seller', name: 'البائع' }, { id: 'none', name: 'استلام مباشر' }]} change={(shippingPayer) => setForm({ ...form, shippingPayer })} />
      {form.shippingPayer === 'buyer' ? <>
        <AppInput label="رسوم الشحن" value={form.shippingFee} onChangeText={(shippingFee) => setForm({ ...form, shippingFee })} />
        <AppOptionPicker label="عملة الشحن" value={form.shippingCurrency} allowEmpty={false} options={currencies} change={(shippingCurrency) => setForm({ ...form, shippingCurrency })} />
      </> : null}
      <AppInput label="ملاحظات" value={form.notes} onChangeText={(notes) => setForm({ ...form, notes })} />
      <AppText>يحسب الخادم رسوم الحماية والإجمالي. يُراجع سند الدفع قبل الشحن، ويمكن فتح نزاع قبل تأكيد الاستلام.</AppText>
      <AppButton label={terms ? '✓ وافقت على شروط الشراء' : 'أوافق على شروط الشراء'} tone="secondary" onPress={() => setTerms(!terms)} />
      {error ? <AppText accessibilityRole="alert">{error}</AppText> : null}
      <AppButton label="إرسال طلب الشراء" loading={busy} disabled={!terms || !(Number(form.price) > 0)} onPress={() => void submit()} />
    </AppModal>
  </>;
}

export function SecureOrders() {
  const router = useRouter();
  const { order } = useLocalSearchParams<{ order?: string }>();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const cache = useQueryClient();
  const user = state.kind === 'authenticated' ? state.user.id : null;
  const [side, setSide] = useState<'buyer' | 'seller'>('buyer');
  const [selected, setSelected] = useState(typeof order === 'string' ? order : '');
  const enabled = online !== false && !!user;
  const base = ['private', 'native', user, 'secure-orders'];
  const list = useQuery({ queryKey: [...base, side], enabled, queryFn: ({ signal }) => session.read((token) => api.secureOrders(side, token, signal)) });
  const detail = useQuery({ queryKey: [...base, 'detail', selected], enabled: enabled && !!selected,
    queryFn: ({ signal }) => session.read((token) => api.secureOrder(selected, token, signal)) });
  return <AppScreen standalone>
    <AppSubpageHeading fallback="/account" title="طلبات الشراء الآمن" />
    {!user ? <AppButton label="تسجيل الدخول" onPress={() => router.push('/account')} /> : online === false ? <AppText>يلزم الاتصال لعرض الطلبات.</AppText> : <>
      <AppSegmented label="نوع الطلبات" value={side} onChange={setSide} options={[
        { value: 'buyer', label: 'مشترياتي' }, { value: 'seller', label: 'مبيعاتي' },
      ]} />
      {list.isPending ? <LoadingState /> : list.isError ? <ErrorState title="تعذر تحميل الطلبات" description="حاول مرة أخرى." onRetry={() => void list.refetch()} /> : !list.data.length ? <AppText>لا توجد طلبات.</AppText> : null}
      {list.data?.map((row) => <AppCard key={label(row._id)}>
        <AppText variant="subtitle">{label(asRecord(row.ad)?.title) || label(row._id)}</AppText>
        <AppText variant="label">{statusNames[label(row.status)] ?? 'حالة غير متاحة'}</AppText>
        <AppText variant="subtitle">{amount(row.totalAmount)} {label(row.currency)}</AppText>
        <AppButton label="عرض الطلب" tone="secondary" onPress={() => setSelected(label(row._id))} />
      </AppCard>)}
      <AppModal open={!!selected} title="تفاصيل طلب الشراء" onClose={() => setSelected('')}>
        {detail.isPending ? <LoadingState /> : detail.isError ? <ErrorState title="تعذر تحميل الطلب" description="حاول مرة أخرى." onRetry={() => void detail.refetch()} /> : null}
        {detail.data ? <SecureOrderActions key={selected} row={detail.data} user={user} changed={() => cache.invalidateQueries({ queryKey: base })} /> : null}
      </AppModal>
    </>}
  </AppScreen>;
}

function SecureOrderActions({ row, user, changed }: { row: Row; user: string; changed: () => Promise<unknown> }) {
  const { session } = useAuth();
  const router = useRouter();
  const { online } = useDataState();
  const active = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [preview, setPreview] = useState('');
  const [pdf, setPdf] = useState('');
  const [review, setReview] = useState({ reliability: '5', communication: '5', deliverySpeed: '5', comment: '' });
  const [reviewImages, setReviewImages] = useState<SelectedImage[]>([]);
  const [form, setForm] = useState({ bankName: '', company: '', trackingNumber: '', reason: '', details: '' });
  const buyer = idOf(row.buyer) === user;
  const seller = idOf(row.seller) === user;
  const payable = buyer && row.status === 'AWAITING_PAYMENT';
  const shipping = seller && row.status === 'PAID_CONFIRMED';
  const pending = seller && row.status === 'PENDING_SELLER_APPROVAL';
  const shipped = buyer && row.status === 'SHIPPED';
  const dispute = (buyer || seller) && (row.status === 'PAID_CONFIRMED' || row.status === 'SHIPPED');
  const reviewable = buyer && !row.reviewed && (row.status === 'DELIVERED' || row.status === 'COMPLETED');
  const payment = asRecord(row.paymentDetails);
  const shipment = asRecord(row.shippingDetails);
  const banks = useQuery({ queryKey: ['public', api.origin, 'secure-order-banks'], enabled: payable && online !== false,
    queryFn: ({ signal }) => api.digitalBanks(signal) });
  const input = (key: keyof typeof form, title: string) => <AppInput label={title} value={form[key]} editable={!busy} onChangeText={(value) => setForm({ ...form, [key]: value })} />;
  async function run(action: () => Promise<unknown>) {
    if (active.current || online === false) return;
    active.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'تعذر إتمام الإجراء.'); }
    finally { active.current = false; setBusy(false); }
  }
  function execute(action: Action, title: string, body: object = {}) {
    Alert.alert(title, 'هل تريد تأكيد الإجراء؟', [{ text: 'رجوع', style: 'cancel' }, { text: 'تأكيد', onPress: () => void run(async () => {
      try { await session.mutate((token, signal) => api.actOnSecureOrder(label(row._id), action, body, token, signal)); setReceipts([]); }
      finally { await changed(); }
    }) }]);
  }
  function upload(action: 'pay' | 'ship') {
    const body = new FormData();
    if (action === 'pay') body.append('bankName', form.bankName);
    else { body.append('company', form.company); body.append('trackingNumber', form.trackingNumber); }
    for (const { file, reference } of action === 'ship' ? receipts.slice(0, 1) : receipts) {
      body.append('paymentReceipt', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
      if (action === 'pay') body.append('transactionNumber', reference);
    }
    execute(action, action === 'pay' ? 'إرسال بيانات الدفع' : 'تسجيل الشحن', body);
  }
  async function pick() {
    const result = await DocumentPicker.getDocumentAsync({ type: receiptTypes, copyToCacheDirectory: true, multiple: payable });
    if (result.canceled) return;
    if (result.assets.some((file) => !receiptTypes.includes(file.mimeType ?? '') || !file.size || file.size > 4 * 1024 * 1024)) throw new Error('اختر صورة أو PDF بحجم لا يتجاوز 4 ميغابايت.');
    setReceipts((previous) => [...(shipping ? [] : previous), ...result.assets.map((file) => ({ file, reference: '' }))].slice(0, 5));
  }
  return <>
    <AppText variant="subtitle">{label(asRecord(row.ad)?.title)}</AppText>
    <AppText>{statusNames[label(row.status)]}</AppText>
    <AppText>السعر {amount(row.amount)} {label(row.currency)} · الشحن {amount(row.shippingFee)} {label(row.shippingCurrency)}</AppText>
    {buyer ? <AppText>الإجمالي {amount(row.totalAmount)} {label(row.currency)} · رسوم الحماية {amount(row.buyerServiceFee)}</AppText> : null}
    {seller ? <AppText>صافي المنتج {amount(row.sellerAmount)} {label(row.currency)}</AppText> : null}
    {label(row.notes) ? <AppText>{label(row.notes)}</AppText> : null}
    {asRecord(row.shippingDetails)?.trackingNumber ? <AppText>{label(asRecord(row.shippingDetails)?.company)} · {label(asRecord(row.shippingDetails)?.trackingNumber)}</AppText> : null}
    {buyer || seller ? <AppButton label="فتح المحادثة" tone="secondary" disabled={busy || !idOf(row.ad)} onPress={() => void run(async () => {
      const id = await session.mutate((token, signal) => api.secureOrderConversation(label(row._id), token, signal));
      router.push({ pathname: '/market/conversation/[id]', params: { id } });
    })} /> : null}
    {buyer || seller ? [...rows(payment?.payments).map((entry) => ({ file: entry.receiptImage, title: `سند الدفع ${label(entry.transactionNumber)}` })),
      { file: shipment?.shippingReceipt, title: 'سند الشحن' }].flatMap(({ file, title }) => {
      const name = /^receipts\/([\w.-]+\.(?:jpe?g|png|webp|pdf))$/i.exec(label(file))?.[1];
      return name ? [<AppButton key={name} label={title} tone="secondary" disabled={busy} onPress={() => void run(async () => {
        setPreview('');
        setPdf('');
        if (/\.pdf$/i.test(name)) setPdf(await session.read((token) => api.secureReceiptPdf(label(row._id), name, token)));
        else setPreview(await session.read((token) => api.secureReceipt(label(row._id), name, token)));
      })} />] : [];
    }) : null}
    {preview ? <>
      <Image source={{ uri: preview }} accessibilityLabel="معاينة السند" resizeMode="contain" style={{ width: '100%', height: 240 }} />
      <AppButton label="إغلاق المعاينة" tone="secondary" onPress={() => setPreview('')} />
    </> : null}
    {pdf ? <SecurePdfPreview data={pdf} close={() => setPdf('')} /> : null}
    {pending ? <>
      <AppButton label="الموافقة على الطلب" disabled={busy} onPress={() => execute('approve', 'الموافقة على الطلب')} />
      {input('reason', 'سبب الرفض')}
      <AppButton label="رفض الطلب" tone="secondary" disabled={busy} onPress={() => execute('reject', 'رفض الطلب', { reason: form.reason })} />
    </> : null}
    {payable ? <>
      {banks.data?.map((bank) => <AppText key={label(bank._id)}>{label(bank.bankName)} · {label(bank.accountOwner)}
        {rows(bank.accounts).map((account) => `\n${label(account.currency)} · ${label(account.accountNumber)}`).join('')}</AppText>)}
      {input('bankName', 'اسم البنك')}
    </> : null}
    {shipping ? <>{input('company', 'شركة الشحن')}{input('trackingNumber', 'رقم التتبع')}</> : null}
    {payable || shipping ? <>
      <AppButton label={payable ? 'اختيار سندات الدفع' : 'إرفاق سند الشحن'} tone="secondary" disabled={busy || receipts.length >= 5} onPress={() => void run(pick)} />
      {receipts.map(({ file, reference }, index) => <AppCard key={file.uri + index}>
        <AppText>{file.name}</AppText>
        {payable ? <AppInput label="رقم العملية" value={reference} onChangeText={(value) => setReceipts(receipts.map((entry, at) => at === index ? { ...entry, reference: value } : entry))} /> : null}
        <AppButton label="إزالة المرفق" tone="secondary" onPress={() => setReceipts(receipts.filter((_, at) => at !== index))} />
      </AppCard>)}
      <AppButton label={payable ? 'إرسال بيانات الدفع' : 'تسجيل الشحن'} loading={busy} disabled={payable ? !form.bankName.trim() || !receipts.length || receipts.some((entry) => !entry.reference.trim()) : !form.company.trim() || !form.trackingNumber.trim()} onPress={() => upload(payable ? 'pay' : 'ship')} />
    </> : null}
    {shipped ? <AppButton label="تأكيد الاستلام" disabled={busy} onPress={() => execute('confirm-delivery', 'تأكيد الاستلام وتحرير المستحقات')} /> : null}
    {dispute ? <>{input('reason', 'سبب النزاع')}{input('details', 'التفاصيل')}<AppButton label="فتح نزاع" tone="secondary" disabled={busy || !form.reason.trim()} onPress={() => execute('dispute', 'فتح نزاع', { reason: form.reason, details: form.details })} /></> : null}
    {reviewable ? <>
      {([['reliability', 'الموثوقية'], ['communication', 'التواصل'], ['deliverySpeed', 'سرعة التسليم']] as const).map(([key, title]) => <AppOptionPicker key={key} label={title}
        value={review[key]} allowEmpty={false} options={['1', '2', '3', '4', '5'].map((id) => ({ id, name: currencyName(id) }))} change={(value) => setReview({ ...review, [key]: value })} />)}
      <AppInput label="تعليق التقييم" value={review.comment} maxLength={1000} onChangeText={(comment) => setReview({ ...review, comment })} />
      <AppButton label={`اختيار صور التقييم (${reviewImages.length}/3)`} tone="secondary" disabled={busy} onPress={() => void run(async () => {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 3 });
        if (!result.canceled) setReviewImages(result.assets.slice(0, 3));
      })} />
      {reviewImages.length ? <AppButton label="إزالة الصور" tone="secondary" onPress={() => setReviewImages([])} /> : null}
      <AppButton label="إرسال التقييم" disabled={busy || review.comment.trim().length < 10} onPress={() => void run(async () => {
        const body = new FormData();
        for (const [field, value] of Object.entries(review)) body.append(field, value);
        await appendImages(body, reviewImages);
        await session.mutate((token, signal) => api.actOnSecureOrder(label(row._id), 'review', body, token, signal));
        await changed();
      })} />
    </> : null}
    {error ? <AppText accessibilityRole="alert">{error}</AppText> : null}
  </>;
}
