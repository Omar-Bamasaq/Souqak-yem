import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { api } from '../../api/api';
import { label, records } from '../../api/commerce';
import { asRecord } from '../../api/contracts';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { appendImages, type SelectedImage } from '../../storage/upload-images';
import { AdGallery } from './AdGallery';

type Row = Record<string, unknown>;
const rows = (value: unknown) => Array.isArray(value) ? records(value) : [];
const words = (value: unknown) => Array.isArray(value) ? value.map(label).filter(Boolean) : [];
const photoLabels: Record<string, string> = { front: 'الواجهة الأمامية', rear: 'الواجهة الخلفية', left_side: 'الجانب الأيسر', right_side: 'الجانب الأيمن', interior: 'المقصورة', dashboard: 'لوحة العدادات', reported_damage: 'الضرر المبلغ عنه', actual_item: 'صورة السلعة الفعلية' };
const inputs = { title: 'العنوان', description: 'الوصف', itemCondition: 'حالة السلعة', defectsNotes: 'العيوب أو الملاحظات', deliveryDetails: 'تفاصيل التسليم', startingPrice: 'السعر الابتدائي', minimumIncrement: 'الحد الأدنى للزيادة' };
const defaults = { title: '', description: '', itemCondition: '', defectsNotes: '', deliveryDetails: '', startingPrice: '', minimumIncrement: '', categoryId: '', governorateId: '', cityId: '', currency: 'YER_ADEN', deliveryMethod: '', durationDays: '' };

function visible(field: Row, fields: Row) {
  const condition = asRecord(field.visibleWhen);
  if (!condition) return true;
  const value = fields[label(condition.key)];
  return Object.hasOwn(condition, 'equals') ? value === condition.equals : Array.isArray(condition.oneOf) && condition.oneOf.includes(value);
}

export function AuctionEditor() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const user = state.kind === 'authenticated' ? state.user.id : null;
  const existing = useQuery({ queryKey: ['private', 'native', user, 'auction-editor', id], enabled: !!id && !!user && online !== false,
    queryFn: ({ signal }) => session.read((token) => api.ownAuction(id!, token, signal)) });
  return <AppScreen standalone>
    <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/market/my-auctions')} />
    <AppText variant="title">{id ? 'تعديل المزاد' : 'إنشاء مزاد'}</AppText>
    {!user ? <AppButton label="تسجيل الدخول" onPress={() => router.push('/account')} /> : online === false ? <AppText>يلزم الاتصال لحفظ المزاد.</AppText> :
      id && existing.isPending ? <LoadingState /> : existing.isError ? <ErrorState title="تعذر فتح المزاد" description="حاول مرة أخرى." onRetry={() => void existing.refetch()} /> :
        <AuctionForm key={id ?? 'new'} initial={existing.data} user={user} />}
  </AppScreen>;
}

function AuctionForm({ initial, user }: { initial?: Row; user: string }) {
  const router = useRouter();
  const cache = useQueryClient();
  const { session } = useAuth();
  const { online } = useDataState();
  const [saved, setSaved] = useState(initial);
  const [form, setForm] = useState(() => Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => {
    const value = initial?.[key];
    return [key, typeof value === 'string' || typeof value === 'number' ? String(value) : fallback];
  })));
  const [fields, setFields] = useState<Row>(asRecord(initial?.categoryDetails) ?? {});
  const [photos, setPhotos] = useState<SelectedImage[]>([]);
  const [labelled, setLabelled] = useState<Record<string, SelectedImage>>({});
  const [expiry, setExpiry] = useState<Record<string, string>>({});
  const [accepted, setAccepted] = useState(false);
  const [preview, setPreview] = useState(!!initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const active = useRef(false);
  const queryKey = ['public', api.origin, 'auction-editor'];
  const categories = useQuery({ queryKey: [...queryKey, 'categories'], queryFn: ({ signal }) => api.auctionCategories(signal) });
  const options = useQuery({ queryKey: [...queryKey, 'options'], queryFn: ({ signal }) => api.auctionSubmission(signal) });
  const areas = useQuery({ queryKey: [...queryKey, 'areas'], queryFn: ({ signal }) => api.governorates(signal) });
  const cities = useQuery({ queryKey: [...queryKey, 'cities', form.governorateId], enabled: !!form.governorateId, queryFn: ({ signal }) => api.cities(form.governorateId, signal) });
  const category = useQuery({ queryKey: [...queryKey, 'category', form.categoryId], enabled: !!form.categoryId, queryFn: ({ signal }) => api.auctionCategoryRequirements(form.categoryId, signal) });
  const rules = category.data;
  const imageKeys = [...new Set([...words(rules?.requiredImageLabels), ...words(rules?.optionalImageLabels)])];
  const fieldRules = rows(rules?.fields);
  const documents = rows(asRecord(saved?.categoryDocuments)?.items);
  const acknowledgment = label(asRecord(options.data?.acknowledgment)?.text);
  const editable = !saved || (saved.participantRole === 'seller' && ['draft', 'rejected'].includes(label(saved.reviewStatus)));
  const canReopen = saved?.participantRole === 'seller' && ['scheduled', 'live'].includes(label(saved.status)) && saved.reviewStatus === 'approved' && saved.bidCount === 0 && documents.length > 0;
  const id = label(saved?.id);
  function change(key: string, value: string) { setPreview(false); setAccepted(false); setForm((previous) => ({ ...previous, [key]: value })); }
  function markDirty() { setPreview(false); setAccepted(false); }
  async function run(task: () => Promise<void>) {
    if (active.current || online === false) return;
    active.current = true;
    setBusy(true); setMessage('');
    try { await task(); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'تعذر تنفيذ الإجراء.'); }
    finally { active.current = false; setBusy(false); }
  }
  async function selectPhoto(key?: string) {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: !key, selectionLimit: key ? 1 : 10 });
    if (result.canceled) return;
    if (key) setLabelled((old) => ({ ...old, [key]: result.assets[0] }));
    else setPhotos(result.assets.slice(0, 10));
    markDirty();
  }
  async function save() {
    const formData = new FormData();
    for (const [key, value] of Object.entries(form)) formData.append(key, key === 'durationDays' && !value ? String(rows(options.data?.durationOptions)[0]?.days ?? '') : value);
    const details = Object.fromEntries(fieldRules.map((field) => label(field.key)).filter((key) => Object.hasOwn(fields, key) && fields[key] !== '').map((key) => [key, fields[key]]));
    formData.set('categoryDetails', JSON.stringify(details));
    const usedKeys = imageKeys.filter((key) => !!labelled[key]);
    formData.set('imageLabels', JSON.stringify(usedKeys));
    await appendImages(formData, imageKeys.length ? usedKeys.map((key) => labelled[key]) : photos);
    const row = await session.mutate((token, signal) => api.saveAuction(id, formData, token, signal));
    setSaved(row); setPreview(true); setAccepted(false); setPhotos([]); setLabelled({});
    await cache.invalidateQueries({ queryKey: ['private', 'native', user, 'auctions'] });
    setMessage('حُفظت بيانات المزاد.');
  }
  async function attach(document: Row) {
    const key = label(document.key);
    const types = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
    const result = await DocumentPicker.getDocumentAsync({ type: types, copyToCacheDirectory: true });
    if (result.canceled) return;
    const file = result.assets[0];
    if (!types.includes(file.mimeType ?? '') || !file.size || file.size > 5 * 1024 * 1024) throw new Error('اختر وثيقة PDF أو صورة لا تتجاوز 5 ميغابايت.');
    const body = new FormData();
    body.set('type', key);
    if (expiry[key]) body.set('expiresAt', expiry[key]);
    body.append('document', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
    const row = await session.mutate((token, signal) => api.uploadAuctionDocument(id, body, token, signal));
    setSaved(row); setAccepted(false); setMessage('رُفعت الوثيقة للمراجعة.');
  }
  return <>
    {saved ? <AppText>حالة المراجعة · {label(saved.rejectionReason) || ({ pending: 'بانتظار المراجعة', approved: 'معتمد', rejected: 'مرفوض', draft: 'مسودة' }[label(saved.reviewStatus)] ?? '')}</AppText> : null}
    {category.isError || options.isError || categories.isError || areas.isError || cities.isError ? <ErrorState title="تعذر تحميل بيانات المزاد" description="حاول مرة أخرى." onRetry={() => {
      void Promise.all([categories.refetch(), options.refetch(), areas.refetch(), ...(form.categoryId ? [category.refetch()] : []), ...(form.governorateId ? [cities.refetch()] : [])]);
    }} /> : null}
    {editable || canReopen ? <>
      <AppOptionPicker label="الفئة" value={form.categoryId} disabled={busy || !!saved} options={(categories.data ?? []).map((row) => ({ id: label(row.id), name: label(row.name) }))} change={(value) => {
        change('categoryId', value); setFields({}); setLabelled({}); setPhotos([]);
      }} />
      {rules?.supported === false ? <AppText>هذه الفئة غير متاحة للمزادات.</AppText> : null}
      {Object.entries(inputs).map(([key, name]) => <AppInput key={key} label={name} value={form[key]} editable={!busy && !canReopen} multiline={key === 'description'} onChangeText={(value) => change(key, value)} />)}
      <AppOptionPicker label="المحافظة" value={form.governorateId} disabled={busy || (!!canReopen && rules?.type !== 'property')} options={areas.data ?? []} change={(value) => { change('governorateId', value); change('cityId', ''); }} />
      <AppOptionPicker label="المدينة" value={form.cityId} disabled={busy || (!!canReopen && rules?.type !== 'property') || !form.governorateId} options={cities.data ?? []} change={(value) => change('cityId', value)} />
      <AppOptionPicker label="طريقة التسليم" value={form.deliveryMethod} disabled={busy || !!canReopen} options={[{ id: 'delivery', name: 'توصيل' }, { id: 'pickup', name: 'استلام' }, { id: 'both', name: 'توصيل أو استلام' }]} change={(value) => change('deliveryMethod', value)} />
      <AppOptionPicker label="العملة" value={form.currency} disabled={busy || !!canReopen} allowEmpty={false} options={['YER_ADEN', 'YER_SANAA', 'SAR', 'USD'].map((id) => ({ id, name: id }))} change={(value) => change('currency', value)} />
      <AppOptionPicker label="المدة" value={form.durationDays || String(rows(options.data?.durationOptions)[0]?.days ?? '')} disabled={busy || !!canReopen} allowEmpty={false} options={rows(options.data?.durationOptions).map((row) => ({ id: String(row.days), name: label(row.label) }))} change={(value) => change('durationDays', value)} />
      {fieldRules.filter((field) => visible(field, fields)).map((field) => {
        const key = label(field.key);
        const name = label(field.label);
        const fieldValue = fields[key];
        const update = (value: unknown) => {
          setFields((old) => {
            const next = { ...old, [key]: value };
            for (const dependent of fieldRules) if (!visible(dependent, next)) delete next[label(dependent.key)];
            return next;
          });
          markDirty();
        };
        if (field.type === 'select' || field.type === 'boolean') return <AppOptionPicker key={key} label={name} disabled={busy} value={fieldValue == null ? '' : String(fieldValue)}
          options={field.type === 'boolean' ? [{ id: 'true', name: 'نعم' }, { id: 'false', name: 'لا' }] : rows(field.options).map((option) => ({ id: label(option.value), name: label(option.label) }))}
          change={(value) => update(field.type === 'boolean' && value !== '' ? value === 'true' : value)} />;
        return <AppInput key={key} label={name} value={fieldValue == null ? '' : String(fieldValue)} multiline={field.type === 'textarea'} editable={!busy}
          maxLength={typeof field.maxLength === 'number' ? field.maxLength : undefined} onChangeText={(value) => update(field.type === 'number' && /^\d+(\.\d+)?$/.test(value) ? Number(value) : value)} />;
      })}
      {!canReopen && (imageKeys.length ? imageKeys.map((key) => <AppButton key={key} label={`${labelled[key] ? '✓ ' : ''}${photoLabels[key] ?? key}`} disabled={busy} tone="secondary" onPress={() => void run(() => selectPhoto(key))} />)
        : <AppButton label={`اختيار صور السلعة (${photos.length}/10)`} disabled={busy} tone="secondary" onPress={() => void run(() => selectPhoto())} />)}
      {(photos.length > 0 || Object.keys(labelled).length > 0) ? <AppButton label="إلغاء اختيار الصور الجديدة" disabled={busy} tone="secondary" onPress={() => { setPhotos([]); setLabelled({}); markDirty(); }} /> : null}
      <AppButton label="حفظ وعرض المزاد" loading={busy} disabled={!rules?.supported || !form.title.trim() || !form.governorateId || !form.deliveryMethod} onPress={() => void run(save)} />
    </> : null}
    {saved && preview ? <AppCard>
      <AppText variant="subtitle">{label(saved.title)}</AppText>
      <AdGallery images={words(saved.images)} title={label(saved.title)} />
      <AppText>{label(saved.description)}</AppText>
      <AppText>{label(saved.startingPrice)} {label(saved.currency)} · {label(saved.durationLabel)}</AppText>
      {rows(rules?.documentTypes).map((document) => {
        const key = label(document.key);
        const uploaded = documents.find((row) => row.type === key);
        return <AppCard key={key}>
          <AppText>{label(document.label)} {document.required ? '· مطلوبة' : ''}</AppText>
          {uploaded ? <AppText>{({ approved: 'معتمدة', pending_review: 'قيد المراجعة', rejected: 'مرفوضة' }[label(uploaded.reviewStatus)] ?? '')} {label(uploaded.rejectionReason) || label(uploaded.reviewNotes)}</AppText> : null}
          {editable && document.expiryMatters ? <AppInput label="انتهاء الوثيقة (YYYY-MM-DD)" value={expiry[key] ?? ''} onChangeText={(value) => setExpiry({ ...expiry, [key]: value })} /> : null}
          {editable ? <AppButton label={uploaded ? 'استبدال الوثيقة' : 'رفع الوثيقة'} tone="secondary" disabled={busy || (document.expiryMatters === true && !/^\d{4}-\d{2}-\d{2}$/.test(expiry[key] ?? ''))} onPress={() => void run(() => attach(document))} /> : null}
        </AppCard>;
      })}
      {editable ? <>
        <AppText>{acknowledgment}</AppText>
        <AppButton label={accepted ? '✓ أقر بصحة البيانات' : 'أقر بصحة البيانات'} tone="secondary" disabled={!acknowledgment || busy} onPress={() => setAccepted(!accepted)} />
        <AppButton label="إرسال للمراجعة" disabled={!acknowledgment || !accepted || busy} onPress={() => void run(async () => {
          await session.mutate((token, signal) => api.submitAuction(id, token, signal));
          await cache.invalidateQueries({ queryKey: ['private', 'native', user, 'auctions'] });
          router.replace('/market/my-auctions');
        })} />
      </> : null}
    </AppCard> : null}
    {message ? <AppText accessibilityRole="alert">{message}</AppText> : null}
  </>;
}
