import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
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
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';

const statuses = [{ id: 'open', name: 'مفتوحة' }, { id: 'closed', name: 'مغلقة' }, { id: 'awarded', name: 'تم الاختيار' }, { id: 'cancelled', name: 'ملغاة' }];
const initial = { q: '', status: 'open', sort: 'newest', governorateId: '', cityId: '', categoryId: '', from: '', to: '' };
const newOffer = { price: '', currency: 'YER_ADEN', availableQuantity: '', deliveryCost: '', validUntil: '', notes: '' };
const name = (value: unknown) => label(asRecord(value)?.name);

export function QuoteDirectory() {
  const router = useRouter();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const userId = state.kind === 'authenticated' ? state.user.id : null;
  const [form, setForm] = useState(initial);
  const [filters, setFilters] = useState(initial);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState('');
  const [offer, setOffer] = useState(newOffer);
  const [working, setWorking] = useState(false);
  const pending = useRef(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const key = ['public', api.origin, 'quotes'];
  const enabled = online !== false;
  const listing = useQuery({ queryKey: [...key, filters, page], enabled, queryFn: ({ signal }) => api.quotes({ ...filters, page: String(page) }, signal) });
  const areas = useQuery({ queryKey: [...key, 'areas'], enabled, queryFn: ({ signal }) => api.governorates(signal) });
  const cities = useQuery({ queryKey: [...key, 'cities', form.governorateId], enabled: enabled && !!form.governorateId, queryFn: ({ signal }) => api.cities(form.governorateId, signal) });
  const categories = useQuery({ queryKey: [...key, 'categories'], enabled, queryFn: ({ signal }) => api.categories(signal) });
  const detail = useQuery({ queryKey: [userId ? 'private' : 'public', 'native', userId, 'quote', selected], enabled: enabled && !!selected,
    queryFn: ({ signal }) => userId ? session.read((token) => api.quote(selected, signal, token)) : api.quote(selected, signal) });
  const item = detail.data;
  const offers = Array.isArray(item?.offers) ? records(item.offers) : [];
  function select(id: string) { setSelected(id); setOffer(newOffer); setError(''); setSent(false); }
  async function submit() {
    if (!userId || !enabled || pending.current || sent) return;
    pending.current = true;
    setWorking(true);
    setError('');
    try {
      await session.mutate((token, signal) => api.submitQuoteOffer(selected, offer, token, signal));
      setSent(true);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'تعذر إرسال العرض.'); }
    finally { pending.current = false; setWorking(false); }
  }
  return <AppScreen standalone>
    <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} />
    <AppText variant="title">تسعيرة</AppText>
    <AppInput label="البحث في طلبات التسعير" value={form.q} maxLength={100} onChangeText={(q) => setForm({ ...form, q })} />
    <AppOptionPicker label="الحالة" value={form.status} options={statuses} change={(status) => setForm({ ...form, status })} />
    <AppOptionPicker label="الترتيب" value={form.sort} options={[{ id: 'newest', name: 'الأحدث' }, { id: 'oldest', name: 'الأقدم' }]} change={(sort) => setForm({ ...form, sort })} />
    <AppOptionPicker label="المحافظة" value={form.governorateId} options={areas.data ?? []} change={(governorateId) => setForm({ ...form, governorateId, cityId: '' })} />
    {form.governorateId ? <AppOptionPicker label="المدينة" value={form.cityId} options={cities.data ?? []} change={(cityId) => setForm({ ...form, cityId })} /> : null}
    <AppOptionPicker label="القسم" value={form.categoryId} options={categories.data ?? []} change={(categoryId) => setForm({ ...form, categoryId })} />
    {(['from', 'to'] as const).map((key) => <AppInput key={key} label={key === 'from' ? 'من تاريخ (YYYY-MM-DD)' : 'إلى تاريخ (YYYY-MM-DD)'} value={form[key]} onChangeText={(value) => setForm({ ...form, [key]: value })} />)}
    <AppButton label="بحث" onPress={() => { setFilters(form); setPage(1); }} />
    <AppButton label="مسح الفلاتر" tone="secondary" onPress={() => { setForm(initial); setFilters(initial); setPage(1); }} />
    {!enabled ? <AppText>يلزم الاتصال لعرض الطلبات.</AppText> : listing.isPending ? <LoadingState /> : listing.isError ? <ErrorState title="???? ???????" description="???? ??? ????." onRetry={() => void listing.refetch()} /> : listing.data.items.length === 0 ? <AppText>لا توجد طلبات مطابقة.</AppText> : null}
    {listing.data?.items.map((row) => <AppCard key={label(row._id)}>
      <AppText variant="subtitle">{label(row.itemName)}</AppText>
      <AppText>{name(row.governorateId)} · {name(row.cityId)} · الكمية {amount(row.quantity)}</AppText>
      <AppButton label="عرض الطلب" tone="secondary" onPress={() => select(label(row._id))} />
    </AppCard>)}
    {page > 1 ? <AppButton label="السابق" tone="secondary" onPress={() => setPage(page - 1)} /> : null}
    {page < (listing.data?.pages ?? 0) ? <AppButton label="التالي" tone="secondary" onPress={() => setPage(page + 1)} /> : null}
    <AppModal open={!!selected} title={label(item?.itemName) || 'طلب تسعير'} onClose={() => { if (!pending.current) select(''); }}>
      {!enabled ? <AppText>يلزم الاتصال لعرض التفاصيل.</AppText> : detail.isPending ? <LoadingState /> : detail.isError ? <ErrorState title="???? ???????" description="???? ??? ????." onRetry={() => void detail.refetch()} /> : null}
      {item ? <>
        <AppText>{label(item.description)}</AppText>
        <AppText>{label(item.specifications)}</AppText>
        <AppText>{name(item.ownerId)} · {name(item.categoryId)}</AppText>
        <AppText>{name(item.governorateId)} · {name(item.cityId)} · الكمية {amount(item.quantity)}</AppText>
        <AppText>{statuses.find(({ id }) => id === item.status)?.name}</AppText>
        {offers.map((row) => <AppCard key={label(row._id)}>
          <AppText>{name(row.userId)} · {amount(row.price)} {label(row.currency)}</AppText>
          <AppText>الكمية {amount(row.availableQuantity)} · التوصيل {amount(row.deliveryCost)}</AppText>
          <AppText>{label(row.notes)}</AppText>
        </AppCard>)}
        {item.status === 'open' && !item.isOwner ? userId ? sent ? <AppText accessibilityRole="alert">تم إرسال عرضك.</AppText> : <>
          <AppOptionPicker label="العملة" value={offer.currency} options={['YER_ADEN', 'YER_SANAA', 'SAR', 'USD'].map((id) => ({ id, name: id }))} change={(currency) => setOffer({ ...offer, currency })} />
          {([['price', 'السعر'], ['availableQuantity', 'الكمية المتاحة'], ['deliveryCost', 'تكلفة التوصيل'], ['validUntil', 'صالح حتى (YYYY-MM-DD)'], ['notes', 'ملاحظات']] as const).map(([key, title]) =>
            <AppInput key={key} label={title} value={offer[key]} onChangeText={(value) => setOffer({ ...offer, [key]: value })} />)}
          {error ? <AppText accessibilityRole="alert">{error}</AppText> : null}
          <AppButton label="إرسال العرض" disabled={!enabled || !offer.price || !offer.availableQuantity} loading={working} onPress={() => void submit()} />
        </> : <AppButton label="سجل الدخول لتقديم عرض" onPress={() => { select(''); router.push('/account'); }} /> : null}
      </> : null}
    </AppModal>
  </AppScreen>;
}
