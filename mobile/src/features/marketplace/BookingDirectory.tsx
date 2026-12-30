import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Linking, Image, View } from 'react-native';
import { api } from '../../api/api';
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
import { AdGallery } from './AdGallery';

type Booking = Awaited<ReturnType<typeof api.bookings>>[number];
const directoryKey = ['public', api.origin, 'bookings'] as const;
const empty = { type: '', governorateId: '', cityId: '', minRating: '', sort: '' };
const ratingLabel = (value: number) => `${value} من 5`;
const stars = [1, 2, 3, 4, 5].map((i) => ({ id: String(i), name: ratingLabel(i) }));
const statuses: Record<string, string> = { pending: 'قيد المراجعة', approved: 'معتمدة', rejected: 'مرفوضة' };

export function BookingDirectory() {
  const router = useRouter();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const client = useQueryClient();
  const userId = state.kind === 'authenticated' ? state.user.id : null;
  const [showFilters, setShowFilters] = useState(false);
  const [view, setView] = useState<'directory' | 'requests'>('directory');
  const [filters, setFilters] = useState(empty);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Booking | null>(null);
  const [message, setMessage] = useState('');
  const rating = useRef(false);
  const [working, setWorking] = useState(false);
  const enabled = online !== false;
  const types = useQuery({ queryKey: [...directoryKey, 'types'], enabled, queryFn: ({ signal }) => api.bookingTypes(signal) });
  const areas = useQuery({ queryKey: [...directoryKey, 'areas'], enabled, queryFn: ({ signal }) => api.governorates(signal) });
  const cities = useQuery({ queryKey: [...directoryKey, 'cities', filters.governorateId], enabled: enabled && !!filters.governorateId,
    queryFn: ({ signal }) => api.cities(filters.governorateId, signal) });
  const listings = useQuery({ queryKey: [...directoryKey, 'listing', filters], enabled,
    queryFn: ({ signal }) => api.bookings(filters, signal) });
  const privateKey = ['private', 'native', userId, 'bookings'];
  const mine = useQuery({ queryKey: [...privateKey, 'own'], enabled: enabled && !!userId,
    queryFn: ({ signal }) => session.read((token) => api.ownBookings(token, signal)) });
  const ratings = useQuery({ queryKey: [...privateKey, 'ratings'], enabled: enabled && !!userId,
    queryFn: ({ signal }) => session.read((token) => api.bookingRatings(token, signal)) });
  const typeOptions = (types.data ?? []).map((id) => ({ id, name: id }));
  const failedOptions = [types, areas, cities].filter((query) => query.isError);
  async function rate(id: string, value: string) {
    if (!userId) { setSelected(null); router.push('/account'); return; }
    if (rating.current || !enabled || ratings.data?.[id]) return;
    rating.current = true;
    setWorking(true);
    setMessage('');
    try {
      await session.mutate((token, signal) => api.rateBooking(id, Number(value), token, signal));
      await Promise.all([client.invalidateQueries({ queryKey: privateKey }), client.invalidateQueries({ queryKey: [...directoryKey, 'listing'] })]);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'تعذّر تسجيل التقييم.'); }
    finally { rating.current = false; setWorking(false); }
  }
  const service = listings.data?.find((item) => item.id === selected?.id) ?? selected;
  return <AppScreen standalone>
    <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} />
    <AppText variant="title" accessibilityRole="header">دليل الخدمات والحجوزات</AppText>
    <AppButton label="أضف خدمتك" onPress={() => userId ? setOpen(true) : router.push('/account')} />
    {userId && <AppSegmented label="عرض الخدمات والحجوزات" value={view} onChange={setView} options={[
      { value: 'directory', label: 'دليل الخدمات' }, { value: 'requests', label: 'طلباتي' },
    ]} />}
    {userId && view === 'requests' ? <>
    {!enabled ? <AppText>اتصل بالإنترنت لمتابعة حالة طلباتك.</AppText> : mine.isPending && <LoadingState />}
    {enabled && mine.isError && <ErrorState title="تعذّر تحميل طلباتك" description="أعد المحاولة لمتابعة حالة طلبات المراجعة."
      onRetry={() => void mine.refetch()} />}
    {mine.isSuccess && !mine.data.length && <AppText>لا توجد طلبات مراجعة لخدماتك حاليًا.</AppText>}
    {mine.data?.map((item) => <AppCard key={item.id}>
      <AppText variant="subtitle">{item.name}</AppText>
      <AppText variant="label">{statuses[item.status] ?? item.status}</AppText>
      {item.status === 'rejected' && item.reason ? <AppText>{item.reason}</AppText> : null}
    </AppCard>)}
    </> : <>
    <AppButton label={showFilters ? 'إخفاء الفلاتر' : 'تصفية الخدمات والترتيب'} tone="secondary"
      icon="options-outline" onPress={() => setShowFilters((visible) => !visible)} />
    {showFilters && <AppCard>
      {failedOptions.length > 0 && <ErrorState title="تعذّر تحميل بعض الفلاتر" description="يمكنك إعادة تحميل خيارات الخدمة والموقع."
        onRetry={() => void Promise.all(failedOptions.map((query) => query.refetch()))} />}
      <AppOptionPicker label="نوع الخدمة" options={typeOptions} value={filters.type}
        change={(type) => setFilters({ ...filters, type })} />
      <AppOptionPicker label="المحافظة" options={areas.data ?? []} value={filters.governorateId}
        change={(governorateId) => setFilters({ ...filters, governorateId, cityId: '' })} />
      <AppOptionPicker label="المدينة" options={cities.data ?? []} value={filters.cityId} disabled={!filters.governorateId}
        change={(cityId) => setFilters({ ...filters, cityId })} />
      <AppOptionPicker label="أقل تقييم" options={stars.slice(1, 4)} value={filters.minRating}
        change={(minRating) => setFilters({ ...filters, minRating })} />
      <AppOptionPicker label="الترتيب" allowEmpty={false} options={[{ id: '', name: 'الأحدث' }, { id: 'rating', name: 'الأعلى تقييمًا' }]}
        value={filters.sort} change={(sort) => setFilters({ ...filters, sort })} />
    </AppCard>}
    {Object.values(filters).some(Boolean) && <AppButton label="إزالة الفلاتر" tone="secondary" onPress={() => setFilters(empty)} />}
    {listings.isError || !enabled ? <ErrorState title="تعذّر تحميل الخدمات" description="تحقق من الاتصال."
      onRetry={enabled ? () => void listings.refetch() : undefined} /> : listings.isPending ? <LoadingState />
      : !listings.data.length ? <AppText>لا توجد خدمات مطابقة.</AppText> : listings.data.map((item) => <AppCard key={item.id}>
        <AppText variant="label">{item.name} · {item.type}</AppText>
        <AppText>{item.area} · {ratingLabel(item.rating)} ({item.count})</AppText>
        <AppButton label="التفاصيل" tone="secondary" onPress={() => { setSelected(item); setMessage(''); }} />
      </AppCard>)}
    </>}
    {service && <AppModal open title={service.name} onClose={() => setSelected(null)}>
      <AdGallery images={service.images} title={service.name} />
      <AppText>{service.type} · {service.area}</AppText>
      <AppText>{service.location}</AppText>
      <AppText>التقييم · {ratingLabel(service.rating)} ({service.count})</AppText>
      {!!service.note && <AppText>{service.note}</AppText>}
      {service.contacts.map((contact, index) => <AppButton key={index} label={contact.label + ' ' + (index + 1)}
        tone="secondary" onPress={() => void Linking.openURL(contact.url).catch(() => Alert.alert('تعذّر فتح وسيلة التواصل'))} />)}
      {!!service.point && <AppButton label="عرض على الخريطة" tone="secondary" onPress={() =>
        void Linking.openURL('geo:' + service.point + '?q=' + encodeURIComponent(service.point)).catch(() => Alert.alert('تعذّر فتح الخريطة'))} />}
      {userId && ratings.isError && <ErrorState title="تعذّر تحميل تقييمك" description="أعد المحاولة للتحقق من تقييمك السابق."
        onRetry={() => void ratings.refetch()} />}
      {ratings.data?.[service.id] ? <AppText>تقييمك · {ratingLabel(ratings.data[service.id])}</AppText> :
        <AppOptionPicker label="تقييم الخدمة" options={stars} allowEmpty={false} disabled={working || !enabled || (!!userId && !ratings.data)}
          change={(value) => Alert.alert('تأكيد التقييم', `إرسال تقييم ${value} من 5؟`, [
            { text: 'إلغاء', style: 'cancel' }, { text: 'إرسال', onPress: () => void rate(service.id, value) },
          ])} />}
      {!!message && <AppText accessibilityRole="alert">{message}</AppText>}
    </AppModal>}
    {open && userId && <BookingForm key={userId} types={typeOptions} areas={areas.data ?? []}
      retryOptions={types.isError || areas.isError ? () => void Promise.all([types, areas].filter((query) => query.isError).map((query) => query.refetch())) : undefined}
      close={() => setOpen(false)}
      saved={() => { setOpen(false); setView('requests'); void client.invalidateQueries({ queryKey: privateKey }); Alert.alert('أُرسلت الخدمة للمراجعة'); }} />}
  </AppScreen>;
}

function BookingForm({ types, areas, retryOptions, close, saved }: {
  retryOptions?: () => void;
  types: { id: string; name: string }[]; areas: { id: string; name: string }[]; close: () => void; saved: () => void;
}) {
  const { session } = useAuth();
  const { online } = useDataState();
  const [form, setForm] = useState<Record<string, string>>({});
  const [images, setImages] = useState<SelectedImage[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const cities = useQuery({ queryKey: [...directoryKey, 'cities', form.governorateId], enabled: !!form.governorateId && online !== false,
    queryFn: ({ signal }) => api.cities(form.governorateId, signal) });
  const input = (key: string, label: string, maxLength: number) => <AppInput key={key} label={label}
    value={form[key] ?? ''} editable={!busy} maxLength={maxLength}
    onChangeText={(value) => setForm((current) => ({ ...current, [key]: value }))} />;
  async function pick() {
    if (active.current || images.length >= 5) return;
    active.current = true;
    setBusy(true);
    try {
      const selection = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'],
        allowsMultipleSelection: true, selectionLimit: 5 - images.length });
      if (!selection.canceled) setImages([...images, ...selection.assets].slice(0, 5));
    } catch { setError('تعذّر فتح الصور.'); }
    finally { active.current = false; setBusy(false); }
  }
  async function submit() {
    if (active.current || online === false) return;
    const contacts = (key: string) => form[key]?.split(/[,،\n]/).map((value) => value.trim()).filter(Boolean).map((value) => ({ value })) ?? [];
    const phones = contacts('phones');
    const whatsapp = contacts('whatsapp');
    if (!form.name?.trim() || !form.type || !form.governorateId || !form.cityId || !form.location?.trim() ||
        !images.length || !phones.length && !whatsapp.length || phones.length > 5 || whatsapp.length > 5) {
      setError('أكمل البيانات وأضف صورة رئيسية ورقم تواصل. الحد الأقصى خمسة أرقام لكل وسيلة.');
      return;
    }
    active.current = true;
    setBusy(true);
    setError('');
    try {
      const body = new FormData();
      for (const [key, value] of Object.entries(form)) if (key !== 'phones' && key !== 'whatsapp') body.append(key, value);
      body.append('phones', JSON.stringify(phones));
      body.append('whatsapp', JSON.stringify(whatsapp));
      await appendImages(body, images);
      await session.mutate((token, signal) => api.submitBooking(body, token, signal));
      saved();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'تعذّر إرسال الخدمة.'); }
    finally { active.current = false; setBusy(false); }
  }
  return <AppModal open title="إضافة خدمة حجز" onClose={() => { if (!active.current) close(); }}>
    {retryOptions && <ErrorState title="تعذّر تحميل خيارات الخدمة أو المحافظة" description="أعد تحميل الخيارات لإكمال الطلب." onRetry={retryOptions} />}
    {input('name', 'اسم الخدمة', 120)}
    <AppOptionPicker label="نوع الخدمة" options={types} value={form.type} allowEmpty={false} disabled={busy}
      change={(type) => setForm({ ...form, type })} />
    <AppOptionPicker label="المحافظة" options={areas} value={form.governorateId} allowEmpty={false} disabled={busy}
      change={(governorateId) => setForm({ ...form, governorateId, cityId: '' })} />
    <AppOptionPicker label="المدينة" options={cities.data ?? []} value={form.cityId} allowEmpty={false}
      disabled={busy || !form.governorateId} change={(cityId) => setForm({ ...form, cityId })} />
    {cities.isError && <ErrorState title="تعذّر تحميل المدن" description="أعد تحميل مدن المحافظة المختارة." onRetry={() => void cities.refetch()} />}
    {input('location', 'العنوان', 300)}
    {input('lat', 'خط العرض، اختياري', 18)}
    {input('lng', 'خط الطول، اختياري', 18)}
    {input('note', 'ملاحظات', 2000)}
    {input('phones', 'أرقام الهاتف مفصولة بفواصل', 204)}
    {input('whatsapp', 'أرقام واتساب مفصولة بفواصل', 204)}
    {images.map((image, index) => <View key={image.uri + index}>
      <Image source={{ uri: image.uri }} style={{ width: 96, height: 72 }} />
      <AppButton label={index === 0 ? 'إزالة الصورة الرئيسية' : 'إزالة الصورة'} tone="secondary" disabled={busy}
        onPress={() => setImages(images.filter((_, position) => index !== position))} />
    </View>)}
    <AppButton label="اختيار الصور" tone="secondary" disabled={busy || images.length >= 5} onPress={() => void pick()} />
    {!!error && <AppText accessibilityRole="alert">{error}</AppText>}
    <AppButton label="إرسال للمراجعة" loading={busy} disabled={online === false} onPress={() => void submit()} />
  </AppModal>;
}
