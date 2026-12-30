import { useQuery } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import * as SecureStore from 'expo-secure-store';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { api } from '../../api/api';
import { amount, label } from '../../api/commerce';
import { asRecord } from '../../api/contracts';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppScreen } from '../../components/AppScreen';
import { AppSubpageHeading } from '../../components/AppSubpageHeading';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';

const status: Record<string, string> = { pending: 'قيد المراجعة', approved: 'مقبول', rejected: 'مرفوض', active: 'نشط', expired: 'منتهي' };
const statusLabel = (value: unknown) => status[label(value).toLowerCase()] ?? label(value);
const fields = { fullName: 'الاسم في الهوية', idNumber: 'رقم الوثيقة', dateOfBirth: 'تاريخ الميلاد (YYYY-MM-DD)', country: 'الدولة', phone: 'رقم الهاتف', address: 'العنوان', occupation: 'المهنة' };
const documents = { idFrontImage: 'وجه الوثيقة', idBackImage: 'ظهر الوثيقة', selfieImage: 'الصورة الشخصية' };

export function SellerVerification() {
  const router = useRouter();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const user = state.kind === 'authenticated' ? state.user.id : null;
  const available = online !== false && !!user;
  const [form, setForm] = useState<Record<string, string>>({ docType: 'id_card' });
  const [files, setFiles] = useState<Record<string, DocumentPicker.DocumentPickerAsset>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const history = useQuery({ queryKey: ['private', 'native', user, 'seller-verification'], enabled: available,
    queryFn: ({ signal }) => session.read((token) => api.sellerVerification(token, signal)) });
  async function pick(key: string) {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    try {
      const selection = await DocumentPicker.getDocumentAsync({ type: allowed, copyToCacheDirectory: false });
      if (selection.canceled) return;
      const file = selection.assets[0];
      if (!allowed.includes(file.mimeType ?? '') || (file.size !== undefined && file.size > 5 * 1024 * 1024)) throw new Error();
      setFiles((old) => ({ ...old, [key]: file }));
      setMessage('');
    } catch { setMessage('اختر صورة أو PDF بحجم لا يتجاوز 5 ميغابايت.'); }
  }
  async function submit() {
    if (!available || sending.current) return;
    sending.current = true;
    setBusy(true);
    setMessage('');
    try {
      const slot = `verification.request.${user}`;
      let key = await SecureStore.getItemAsync(slot);
      if (!key) {
        key = `native-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
        await SecureStore.setItemAsync(slot, key);
      }
      const data = new FormData();
      data.append('idempotencyKey', key);
      for (const [name, value] of Object.entries(form)) data.append(name, value.trim());
      for (const [name, file] of Object.entries(files)) data.append(name, { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
      await session.mutate((token, signal) => api.submitSellerVerification(data, token, signal));
      await SecureStore.deleteItemAsync(slot);
      setFiles({}); setForm({ docType: 'id_card' }); setMessage('أُرسل طلب التوثيق للمراجعة.');
      await history.refetch();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'تعذر إرسال الطلب.'); }
    finally { sending.current = false; setBusy(false); }
  }
  const ready = ['fullName', 'idNumber', 'dateOfBirth', 'country', 'phone'].every((key) => form[key]?.trim()) && !!files.idFrontImage;
  return <AppScreen standalone>
    <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/account')} />
    <AppText variant="title">توثيق البائع</AppText>
    {!user ? <AppButton label="تسجيل الدخول" onPress={() => router.push('/account')} /> : !available ? <AppText>يلزم الاتصال لإرسال طلب التوثيق.</AppText> : <>
      {history.isPending ? <LoadingState /> : history.isError ? <ErrorState title="تعذر تحميل الطلبات" description="حاول مرة أخرى." onRetry={() => void history.refetch()} /> : null}
      {history.data?.map((row) => <AppCard key={label(row._id)}><AppText>{statusLabel(row.status)} · {label(row.createdAt).slice(0, 10)}</AppText><AppText>{label(row.rejectionReason)}</AppText></AppCard>)}
      {!history.data?.some((row) => row.status === 'pending') && history.isSuccess ? <>
        <AppOptionPicker label="نوع الوثيقة" value={form.docType} allowEmpty={false} options={[{ id: 'id_card', name: 'بطاقة الهوية' }, { id: 'passport', name: 'جواز السفر' }]} change={(docType) => setForm({ ...form, docType })} disabled={busy} />
        {Object.entries(fields).map(([key, title]) => <AppInput key={key} label={title} value={form[key] ?? ''} editable={!busy} maxLength={200} onChangeText={(value) => setForm({ ...form, [key]: value })} />)}
        {Object.entries(documents).map(([key, title]) => <AppCard key={key}>
          <AppButton label={files[key]?.name || title} tone="secondary" disabled={busy} onPress={() => void pick(key)} />
          {files[key] ? <AppButton label="إزالة المرفق" tone="secondary" disabled={busy} onPress={() => setFiles(Object.fromEntries(Object.entries(files).filter(([name]) => name !== key)))} /> : null}
        </AppCard>)}
        <AppButton label="إرسال طلب التوثيق" disabled={!ready} loading={busy} onPress={() => void submit()} />
      </> : null}
      {message ? <AppText accessibilityRole="alert">{message}</AppText> : null}
    </>}
  </AppScreen>;
}

export function Subscriptions() {
  const router = useRouter();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const user = state.kind === 'authenticated' ? state.user.id : null;
  const query = useQuery({ queryKey: ['private', 'native', user, 'subscriptions'], enabled: !!user && online !== false,
    queryFn: ({ signal }) => session.read(async (token) => {
      const [requests, store, family] = await Promise.all([api.subscriptions(token, signal), api.ownerStoreProfile('store', token, signal), api.ownerStoreProfile('family-production', token, signal)]);
      return { requests, store, family };
    }) });
  return <AppScreen standalone header={<AppSubpageHeading title="الاشتراكات والطلبات" fallback="/account" />}>
    {!user ? <AppButton label="تسجيل الدخول" onPress={() => router.push('/account')} /> : online === false ? <AppText>يلزم الاتصال لعرض الاشتراكات.</AppText> : <>
      <AppButton label="الترويج" onPress={() => router.push('/market/promotions')} />
      <AppButton label="توثيق البائع" tone="secondary" onPress={() => router.push('/market/seller-verification')} />
      {query.isPending ? <LoadingState /> : query.isError ? <ErrorState title="تعذر تحميل الاشتراكات" description="حاول مرة أخرى." onRetry={() => void query.refetch()} /> : <>
        {([['store', query.data.store], ['family-production', query.data.family]] as const).flatMap(([type, row]) => row ? [<AppCard key={row.id}>
          <AppText variant="caption">{type === 'store' ? 'متجر' : 'أسرة منتجة'}</AppText>
          <AppText variant="subtitle">{row.name}</AppText><AppText>{statusLabel(row.status)} · {row.subscription?.name ?? ''}</AppText>
          {row.subscription?.end ? <AppText>انتهاء الاشتراك {row.subscription.end.slice(0, 10)}</AppText> : null}
          <AppButton label="إدارة النشاط" tone="secondary" onPress={() => router.push('/market/my-store')} />
          <AppButton label="تفاصيل الاشتراك" tone="secondary"
            onPress={() => router.push({ pathname: '/market/store-subscription', params: { type } })} />
        </AppCard>] : [])}
        {!query.data.requests.length ? <AppText>لا توجد طلبات اشتراك.</AppText> : null}
        {query.data.requests.map((row) => <AppCard key={label(row._id)}>
          <AppText variant="subtitle">{label(asRecord(row.planSnapshot)?.name) || label(asRecord(row.plan)?.name)}</AppText>
          <AppText>{statusLabel(row.status)} · {amount(row.price)} {label(row.currency)}</AppText>
          <AppText>{label(row.createdAt).slice(0, 10)} {label(row.rejectionReason)}</AppText>
        </AppCard>)}
      </>}
    </>}
  </AppScreen>;
}
