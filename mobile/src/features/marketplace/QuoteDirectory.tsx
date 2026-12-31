import { currencyName } from '../../design/display-format';
import { AppSubpageHeading } from '../../components/AppSubpageHeading';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Linking } from 'react-native';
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
import { AdGallery } from './AdGallery';
import { NewQuote } from './NewQuote';

const statuses = [{ id: 'open', name: 'مفتوحة' }, { id: 'closed', name: 'مغلقة' }, { id: 'awarded', name: 'تم الاختيار' }, { id: 'cancelled', name: 'ملغاة' }];
const initial = { q: '', status: 'open', sort: 'newest', governorateId: '', cityId: '', categoryId: '', from: '', to: '' };
const newOffer = { price: '', currency: 'YER_ADEN', availableQuantity: '', deliveryCost: '', validUntil: '', notes: '' };
const name = (value: unknown) => label(asRecord(value)?.name);

export function QuoteDirectory() {
  const router = useRouter();
  const cache = useQueryClient();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const userId = state.kind === 'authenticated' ? state.user.id : null;
  const [advanced, setAdvanced] = useState(false);
  const [form, setForm] = useState(initial);
  const [filters, setFilters] = useState(initial);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState('');
  const [scope, setScope] = useState<'public' | 'own' | 'offers'>('public');
  const [creating, setCreating] = useState(false);
  const [report, setReport] = useState('');
  const [offer, setOffer] = useState(newOffer);
  const [working, setWorking] = useState(false);
  const pending = useRef(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const key = ['public', api.origin, 'quotes'];
  const privateKey = ['private', 'native', userId, 'quote-lists'];
  const enabled = online !== false;
  const listing = useQuery({ queryKey: [...key, filters, page], enabled: enabled && scope === 'public', queryFn: ({ signal }) => api.quotes({ ...filters, page: String(page) }, signal) });
  const own = useQuery({ queryKey: [...privateKey, 'own'], enabled: enabled && !!userId && scope === 'own',
    queryFn: ({ signal }) => session.read((token) => api.ownQuotes(false, token, signal)) });
  const areas = useQuery({ queryKey: [...key, 'areas'], enabled, queryFn: ({ signal }) => api.governorates(signal) });
  const cities = useQuery({ queryKey: [...key, 'cities', form.governorateId], enabled: enabled && !!form.governorateId, queryFn: ({ signal }) => api.cities(form.governorateId, signal) });
  const categories = useQuery({ queryKey: [...key, 'categories'], enabled, queryFn: ({ signal }) => api.categories(signal) });
  const failedFilters = [areas, cities, categories].filter((query) => query.isError);
  const detail = useQuery({ queryKey: [userId ? 'private' : 'public', 'native', userId, 'quote', selected], enabled: enabled && !!selected,
    queryFn: ({ signal }) => userId ? session.read((token) => api.quote(selected, signal, token)) : api.quote(selected, signal) });
  const item = detail.data;
  const personalOffers = useQuery({ queryKey: [...privateKey, 'offers'],
    enabled: enabled && !!userId && (scope === 'offers' || (!!item && !item.isOwner)),
    queryFn: ({ signal }) => session.read((token) => api.ownQuotes(true, token, signal)) });
  const mine = personalOffers.data?.find((row) => row._id === selected);
  const offers = Array.isArray(item?.offers) && item.isOwner ? records(item.offers) : Array.isArray(mine?.offers) ? records(mine.offers) : [];
  const personal = scope === 'own' ? own : personalOffers;
  const visible = scope === 'public' ? listing.data?.items : userId ? personal.data : undefined;
  function select(id: string) { setSelected(id); setOffer(newOffer); setError(''); setSent(false); setReport(''); }
  async function run(action: () => Promise<unknown>) {
    if (!userId || !enabled || pending.current) return;
    pending.current = true;
    setWorking(true);
    setError('');
    try {
      await action();
      await Promise.all([cache.invalidateQueries({ queryKey: key }), cache.invalidateQueries({ queryKey: privateKey }), ...(selected ? [detail.refetch()] : [])]);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'تعذر إتمام الإجراء.'); }
    finally { pending.current = false; setWorking(false); }
  }
  function change(action: Parameters<typeof api.quoteAction>[1], title: string) {
    Alert.alert(title, 'هل تريد تأكيد هذا الإجراء؟', [{ text: 'رجوع', style: 'cancel' }, { text: 'تأكيد', onPress: () => void run(async () => {
      await session.mutate((token, signal) => api.quoteAction(selected, action, token, signal));
      if ('reason' in action) select('');
    }) }]);
  }
  async function submit() {
    if (!userId || !enabled || pending.current || sent) return;
    pending.current = true;
    setWorking(true);
    setError('');
    try {
      await session.mutate((token, signal) => api.submitQuoteOffer(selected, offer, token, signal));
      setSent(true);
      await cache.invalidateQueries({ queryKey: privateKey });
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'تعذر إرسال العرض.'); }
    finally { pending.current = false; setWorking(false); }
  }
  return <AppScreen standalone>
    <AppSubpageHeading fallback="/" title="تسعيرة" />
    <AppSegmented label="عرض الطلبات" value={scope} options={[
      { value: 'public', label: 'الطلبات العامة' }, { value: 'own', label: 'طلباتي' }, { value: 'offers', label: 'عروضي' },
    ]} onChange={(value) => {
      if (value === 'public') setScope(value);
      else if (userId && (value === 'own' || value === 'offers')) setScope(value);
      else router.push('/account');
    }} />
    <AppButton label="طلب تسعير جديد" disabled={!enabled} onPress={() => { if (userId) { setError(''); setCreating(true); } else router.push('/account'); }} />
    {scope === 'public' ? <>
    <AppInput label="البحث في طلبات التسعير" value={form.q} maxLength={100} onChangeText={(q) => setForm({ ...form, q })} />
    <AppButton label={advanced ? 'إخفاء خيارات التصفية' : 'خيارات التصفية والترتيب'} tone="secondary"
      icon="options-outline" onPress={() => setAdvanced((open) => !open)} />
    {advanced && <AppCard>
      {failedFilters.length > 0 && <ErrorState title="تعذّر تحميل بعض الفلاتر" description="أعد تحميل خيارات القسم والموقع."
        onRetry={() => void Promise.all(failedFilters.map((query) => query.refetch()))} />}
      <AppOptionPicker label="الحالة" value={form.status} options={statuses} change={(status) => setForm({ ...form, status })} />
      <AppOptionPicker label="الترتيب" value={form.sort} options={[{ id: 'newest', name: 'الأحدث' }, { id: 'oldest', name: 'الأقدم' }]} change={(sort) => setForm({ ...form, sort })} />
      <AppOptionPicker label="المحافظة" value={form.governorateId} options={areas.data ?? []} change={(governorateId) => setForm({ ...form, governorateId, cityId: '' })} />
      {form.governorateId ? <AppOptionPicker label="المدينة" value={form.cityId} options={cities.data ?? []} change={(cityId) => setForm({ ...form, cityId })} /> : null}
      <AppOptionPicker label="القسم" value={form.categoryId} options={categories.data ?? []} change={(categoryId) => setForm({ ...form, categoryId })} />
      {(['from', 'to'] as const).map((key) => <AppInput key={key} label={key === 'from' ? 'من تاريخ (YYYY-MM-DD)' : 'إلى تاريخ (YYYY-MM-DD)'} value={form[key]} onChangeText={(value) => setForm({ ...form, [key]: value })} />)}
    </AppCard>}
    <AppButton label="بحث" onPress={() => { setFilters(form); setPage(1); setAdvanced(false); }} />
    <AppButton label="مسح الفلاتر" tone="secondary" onPress={() => { setForm(initial); setFilters(initial); setPage(1); }} />
    </> : null}
    {!enabled ? <AppText>يلزم الاتصال لعرض الطلبات.</AppText> : (scope === 'public' ? listing : personal).isLoading ? <LoadingState /> : (scope === 'public' ? listing : personal).isError ? <ErrorState title="تعذر التحميل" description="حاول مرة أخرى." onRetry={() => void (scope === 'public' ? listing : personal).refetch()} /> : visible?.length === 0 ? <AppText>لا توجد طلبات مطابقة.</AppText> : null}
    {visible?.map((row) => <AppCard key={label(row._id)}>
      <AppText variant="subtitle">{label(row.itemName)}</AppText>
      <AppText>{name(row.governorateId)} · {name(row.cityId)} · الكمية {amount(row.quantity)}</AppText>
      <AppButton label="عرض الطلب" tone="secondary" onPress={() => select(label(row._id))} />
    </AppCard>)}
    {scope === 'public' && page > 1 ? <AppButton label="السابق" tone="secondary" onPress={() => setPage(page - 1)} /> : null}
    {scope === 'public' && page < (listing.data?.pages ?? 0) ? <AppButton label="التالي" tone="secondary" onPress={() => setPage(page + 1)} /> : null}
    {creating && enabled && userId ? <AppModal open title="طلب تسعير جديد" onClose={() => { if (!pending.current) setCreating(false); }}>
      {error ? <AppText accessibilityRole="alert">{error}</AppText> : null}
      <NewQuote areas={areas.data ?? []} categories={categories.data ?? []} busy={working} submit={(body) => run(async () => {
        const created = await session.mutate((token, signal) => api.createQuote(body, token, signal));
        setCreating(false); setScope('own'); select(label(created._id));
      })} />
    </AppModal> : null}
    <AppModal open={!!selected} title={label(item?.itemName) || 'طلب تسعير'} onClose={() => { if (!pending.current) select(''); }}
      footer={enabled && item?.status === 'open' && !item.isOwner && userId &&
        !sent && !mine && !personalOffers.isError && personalOffers.data !== undefined ?
        <AppButton label="إرسال العرض" disabled={!offer.price || !offer.availableQuantity} loading={working}
          onPress={() => void submit()} /> : undefined}>
      {!enabled ? <AppText>يلزم الاتصال لعرض التفاصيل.</AppText> : detail.isPending ? <LoadingState /> : detail.isError ? <ErrorState title="تعذر التحميل" description="حاول مرة أخرى." onRetry={() => void detail.refetch()} /> : null}
      {item && enabled ? <>
        {label(item.image) ? <AdGallery images={[label(item.image)]} title={label(item.itemName)} /> : null}
        <AppText>{label(item.description)}</AppText>
        <AppText>{label(item.specifications)}</AppText>
        <AppText>{name(item.ownerId)} · {name(item.categoryId)}</AppText>
        <AppText>{name(item.governorateId)} · {name(item.cityId)} · الكمية {amount(item.quantity)}</AppText>
        <AppText>{statuses.find(({ id }) => id === item.status)?.name}</AppText>
        {item.isOwner && item.moderationStatus !== 'approved' ? <AppText>{label(item.moderationReason) || 'الطلب تحت المراجعة.'}</AppText> : null}
        {item.isOwner && item.status === 'open' && item.moderationStatus === 'approved' ? <>
          <AppButton label="إغلاق الطلب" disabled={working} tone="secondary" onPress={() => change({ status: 'closed' }, 'إغلاق الطلب')} />
          <AppButton label="إلغاء الطلب" disabled={working} tone="secondary" onPress={() => change({ status: 'cancelled' }, 'إلغاء الطلب')} />
        </> : null}
        {offers.map((row) => <AppCard key={label(row._id)}>
          <AppText>{name(row.userId)} · {amount(row.price)} {currencyName(label(row.currency))}</AppText>
          <AppText>الكمية {amount(row.availableQuantity)} · التوصيل {amount(row.deliveryCost)}</AppText>
          <AppText>{label(row.notes)}</AppText>
          {row.validUntil ? <AppText>صالح حتى {label(row.validUntil).slice(0, 10)}</AppText> : null}
          {row._id === item.selectedOfferId ? <AppText>العرض المختار</AppText> : null}
          {item.isOwner && row._id === item.selectedOfferId && /^\+?\d{6,20}$/.test(label(row.contactPhone)) ? <>
            <AppButton label="اتصال" tone="secondary" onPress={() => void Linking.openURL(`tel:${label(row.contactPhone)}`).catch(() => setError('تعذر فتح الاتصال.'))} />
            <AppButton label="واتساب" tone="secondary" onPress={() => void Linking.openURL(`https://wa.me/${label(row.contactPhone).replace(/^\+|^00/, '')}`).catch(() => setError('تعذر فتح واتساب.'))} />
          </> : null}
          {item.isOwner && item.status === 'open' && item.moderationStatus === 'approved' ? <AppButton label="اختيار العرض" disabled={working} onPress={() => change({ offerId: label(row._id) }, 'اختيار العرض')} /> : null}
        </AppCard>)}
        {item.status === 'open' && !item.isOwner ? userId ? sent || mine ? <AppText accessibilityRole="alert">تم إرسال عرضك.</AppText>
          : personalOffers.isError ? <ErrorState title="تعذر التحقق من عروضك" description="أعد تحميل عروضك قبل إرسال عرض جديد." onRetry={() => void personalOffers.refetch()} />
          : personalOffers.data === undefined ? <LoadingState /> : <>
          <AppOptionPicker label="العملة" value={offer.currency} options={['YER_ADEN', 'YER_SANAA', 'SAR', 'USD'].map((id) => ({ id, name: currencyName(id) }))} change={(currency) => setOffer((current) => ({ ...current, currency }))} />
          {([['price', 'السعر'], ['availableQuantity', 'الكمية المتاحة'], ['deliveryCost', 'تكلفة التوصيل'], ['validUntil', 'صالح حتى (YYYY-MM-DD)'], ['notes', 'ملاحظات']] as const).map(([key, title]) =>
            <AppInput key={key} label={title} value={offer[key]}
              keyboardType={key === 'price' || key === 'deliveryCost' ? 'decimal-pad' : key === 'availableQuantity' ? 'number-pad' : 'default'}
              onChangeText={(value) => setOffer((current) => ({ ...current, [key]: value }))} />)}
        </> : <AppButton label="سجل الدخول لتقديم عرض" onPress={() => { select(''); router.push('/account'); }} /> : null}
        {userId && !item.isOwner ? <>
          <AppInput label="سبب الإبلاغ" value={report} maxLength={500} onChangeText={setReport} />
          <AppButton label="إبلاغ" disabled={working || !report.trim()} tone="secondary" onPress={() => change({ reason: report.trim() }, 'إبلاغ عن الطلب')} />
        </> : null}
        {error ? <AppText accessibilityRole="alert">{error}</AppText> : null}
      </> : null}
    </AppModal>
  </AppScreen>;
}
