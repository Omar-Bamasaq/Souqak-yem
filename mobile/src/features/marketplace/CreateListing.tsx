import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Image, StyleSheet, View } from 'react-native';
import { api } from '../../api/api';
import { ApiError } from '../../api/errors';
import { isPublicId, type decodeListingEditor } from '../../api/marketplace';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppInput } from '../../components/AppInput';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { useAppTheme } from '../../design/theme';
import { radius, space } from '../../design/tokens';
import { readListingDraft, saveListingDraft, type ListingForm } from './listing-draft';
import { MarketImage } from './Cards';

type SelectedImage = { uri: string; width: number; height: number };
type ExistingListing = ReturnType<typeof decodeListingEditor>;
const currencies = [
  { id: 'YER_ADEN', name: 'ريال يمني (عدن)' }, { id: 'YER_SANAA', name: 'ريال يمني (صنعاء)' },
  { id: 'SAR', name: 'ريال سعودي' }, { id: 'USD', name: 'دولار' },
];
const conditions = [{ id: 'new', name: 'جديد' }, { id: 'used', name: 'مستعمل' }, { id: 'like_new', name: 'كالجديد' }];
const blank = (adType = ''): ListingForm => ({ adType, currency: 'YER_ADEN', condition: 'used' });

async function appendImages(formData: FormData, images: SelectedImage[]) {
  for (const [index, image] of images.entries()) {
    const context = ImageManipulator.manipulate(image.uri);
    try {
      if (Math.max(image.width, image.height) > 1600) context.resize(image.width >= image.height ? { width: 1600 } : { height: 1600 });
      const rendered = await context.renderAsync();
      try {
        const result = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.82 });
        const part = { uri: result.uri, name: `listing-${index + 1}.jpg`, type: 'image/jpeg' };
        formData.append('images', part as unknown as Blob);
      } finally { rendered.release(); }
    } finally { context.release(); }
  }
}

export function CreateListingScreen() {
  const { state } = useAuth();
  const router = useRouter();
  if (state.kind === 'checking') return <AppScreen><LoadingState /></AppScreen>;
  if (state.kind !== 'authenticated') return <AppScreen>
    <AppText>سجّل الدخول لإضافة إعلان.</AppText>
    <AppButton label="الحساب" onPress={() => router.push('/account')} />
  </AppScreen>;
  return <Composer key={state.user.id} userId={state.user.id} />;
}

export function EditListingScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const userId = state.kind === 'authenticated' ? state.user.id : null;
  const query = useQuery({ queryKey: ['private', 'native', userId, 'listing-editor', id],
    enabled: !!userId && isPublicId(id) && online !== false,
    queryFn: ({ signal }) => session.read((token) => api.listingEditor(id!, token, signal)) });
  if (!userId || !isPublicId(id) || online === false || query.isError) return <AppScreen standalone>
    <ErrorState title="تعذّر فتح الإعلان للتعديل" description="تحقق من الاتصال وصلاحية حسابك للوصول إلى الإعلان."
      onRetry={userId && isPublicId(id) && online !== false ? () => void query.refetch() : undefined} />
  </AppScreen>;
  if (query.isPending) return <AppScreen standalone><LoadingState /></AppScreen>;
  if (query.data.archived || query.data.sold) return <AppScreen standalone><AppText>هذا الإعلان غير متاح للتعديل.</AppText></AppScreen>;
  return <Composer key={userId + ':' + id} userId={userId} existing={query.data} />;
}

function Composer({ userId, existing }: { userId: string; existing?: ExistingListing }) {
  const { session } = useAuth();
  const { colors } = useAppTheme();
  const { online } = useDataState();
  const router = useRouter();
  const client = useQueryClient();
  const [form, setForm] = useState<ListingForm>(() => existing?.form ?? blank());
  const [images, setImages] = useState<SelectedImage[]>([]);
  const [oldImages, setOldImages] = useState(existing?.images ?? []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [phoneRequired, setPhoneRequired] = useState(false);
  const editing = useRef(false);
  const set = (key: string, value: string) => setForm((current) => ({ ...current, [key]: value }));
  const category = form.subcategory || form.category;
  const sell = form.adType === 'sell';
  const imageLimit = Math.max(0, 10 - oldImages.length);
  const key = ['public', api.origin, 'listing-options'];
  const categories = useQuery({ queryKey: [...key, 'categories'], enabled: !!form.adType && online !== false,
    queryFn: ({ signal }) => api.categories(signal) });
  const children = useQuery({ queryKey: [...key, 'children', form.category], enabled: !!form.category && online !== false,
    queryFn: ({ signal }) => api.categoryChildren(form.category, signal) });
  const attributes = useQuery({ queryKey: [...key, 'attributes', category], enabled: sell && !!category && online !== false,
    queryFn: ({ signal }) => api.categoryAttributes(category, signal) });
  const governorates = useQuery({ queryKey: [...key, 'governorates'], enabled: !!form.adType && online !== false,
    queryFn: ({ signal }) => api.governorates(signal) });
  const cities = useQuery({ queryKey: [...key, 'cities', form.governorate], enabled: !!form.governorate && online !== false,
    queryFn: ({ signal }) => api.cities(form.governorate, signal) });
  const draft = useQuery({ queryKey: ['private', 'native', userId, 'listing-draft'],
    queryFn: async () => (await readListingDraft(userId)) ?? null, retry: false, enabled: !existing });

  async function chooseImages(camera: boolean) {
    if (editing.current || images.length >= imageLimit) return;
    editing.current = true;
    setBusy(true);
    setMessage('');
    try {
      if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
        setMessage('يحتاج التقاط الصور إلى إذن الكاميرا.');
        return;
      }
      const result = camera ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'] })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: imageLimit - images.length });
      if (!result.canceled) setImages((current) => [...current, ...result.assets].slice(0, imageLimit));
    } catch {
      setMessage('تعذّر فتح الصور. أعد المحاولة.');
    } finally {
      editing.current = false;
      setBusy(false);
    }
  }

  async function publish() {
    if (editing.current || online === false) return;
    const price = form.onContact === '1' ? 0 : Number(form.price || 0);
    if (form.title?.trim().length < 3 || !form.title || !category || !form.governorate || !form.city ||
        !Number.isFinite(price) || price < 0 || (sell && (!images.length && !oldImages.length || (!form.onContact && price === 0)))) {
      setMessage('أكمل العنوان والفئة والموقع. يتطلب إعلان البيع صورة وسعرًا عند عرض السعر.');
      return;
    }
    if (sell && attributes.data?.some((attribute) => attribute.required && !form['attr_' + attribute.id]?.trim())) {
      setMessage('أكمل خصائص الفئة المطلوبة قبل النشر.');
      return;
    }
    if (sell && (attributes.isPending || attributes.isError)) {
      setMessage('انتظر تحميل خصائص الفئة قبل نشر الإعلان.');
      return;
    }
    editing.current = true;
    setBusy(true);
    setMessage('');
    setPhoneRequired(false);
    try {
      const formData = new FormData();
      const fields = { title: form.title.trim(), description: form.description ?? '', price: String(price),
        currency: form.currency || 'YER_ADEN', categoryId: category, governorateId: form.governorate, cityId: form.city,
        adType: form.adType, condition: form.condition || 'used', negotiable: String(form.negotiable === '1'),
        priceOnContact: String(form.onContact === '1') };
      for (const [name, value] of Object.entries(fields)) formData.append(name, value);
      for (const [name, flag] of [['phone', 'showPhone'], ['whatsapp', 'showWhatsApp']]) {
        if (form[name]?.trim()) { formData.append(flag, 'true'); formData.append(name, form[name].trim()); }
        else if (existing) formData.append(flag, 'false');
      }
      const values = attributes.data?.flatMap(({ id }) => form['attr_' + id]?.trim()
        ? [{ attributeId: id, value: form['attr_' + id].trim() }] : []);
      if (values?.length) formData.append('attributes', JSON.stringify(values));
      await appendImages(formData, images);
      await session.mutate((token, signal) => existing
        ? api.updateListing(existing.id, formData, token, signal) : api.createListing(formData, token, signal));
      void client.invalidateQueries({ queryKey: ['private', 'native', userId, 'own-listings'] });
      if (existing) {
        client.removeQueries({ queryKey: ['private', 'native', userId, 'listing-editor', existing.id] });
        router.dismissTo('/market/my-listings');
      } else {
        setForm(blank());
        setImages([]);
        router.push('/market/my-listings');
      }
    } catch (error) {
      setPhoneRequired(error instanceof ApiError && error.code === 'PHONE_VERIFICATION_REQUIRED');
      setMessage(error instanceof Error ? error.message : 'تعذّر إرسال الإعلان.');
    } finally {
      editing.current = false;
      setBusy(false);
    }
  }

  async function removeImage(filename: string) {
    if (!existing || editing.current || online === false) return;
    editing.current = true;
    setBusy(true);
    setMessage('');
    try {
      const updated = await session.mutate((token, signal) => api.removeListingImage(existing.id, filename, token, signal));
      setOldImages(updated.images);
      void client.invalidateQueries({ queryKey: ['private', 'native', userId, 'own-listings'] });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'تعذّر حذف الصورة.');
    } finally {
      editing.current = false;
      setBusy(false);
    }
  }

  const field = (name: string, label: string, maxLength: number, keyboardType: 'default' | 'decimal-pad' | 'phone-pad' = 'default') =>
    <AppInput label={label} value={form[name] ?? ''} onChangeText={(value) => set(name, value)}
      maxLength={maxLength} keyboardType={keyboardType} editable={!busy} multiline={name === 'description'} />;
  const optionsError = [categories, children, attributes, governorates, cities].some((query) => query.isError);
  return <AppScreen standalone={!!existing}>
    {existing && <AppButton label="رجوع" tone="secondary" onPress={() => router.back()} disabled={busy} />}
    <AppText variant="title" accessibilityRole="header">{existing ? 'تعديل الإعلان' : form.adType ? (sell ? 'بيع غرض' : 'طلب غرض') : 'نوع الإعلان'}</AppText>
    {message && <AppText accessibilityRole="alert" color={colors.selected}>{message}</AppText>}
    {phoneRequired && <AppButton label="توثيق الهاتف من الحساب" onPress={() => router.push('/account')} />}
    {!form.adType ? <>
      <AppButton label="بيع غرض" onPress={() => setForm(blank('sell'))} />
      <AppButton label="طلب غرض" onPress={() => setForm(blank('order'))} />
      {draft.data && <AppButton label="استئناف مسودة الإعلان" tone="secondary" onPress={() => setForm(draft.data!)} />}
    </> : <>
      {!existing && <AppButton label="تغيير نوع الإعلان" tone="secondary" disabled={busy} onPress={() => { setForm(blank()); setImages([]); }} />}
      {field('title', 'عنوان الإعلان', 120)}
      {field('description', 'الوصف', 2000)}
      {optionsError && <AppButton label="إعادة تحميل الحقول" tone="secondary" disabled={busy || online === false}
        onPress={() => {
          for (const query of [categories, children, attributes, governorates, cities]) if (query.isError) void query.refetch();
        }} />}
      <AppOptionPicker label="الفئة الرئيسية" options={(categories.data ?? []).filter((option) => option.slug !== 'purchase-orders')}
        value={form.category} disabled={busy} change={(value) => {
          setForm((current) => ({ ...Object.fromEntries(Object.entries(current).filter(([name]) => !name.startsWith('attr_'))),
            category: value, subcategory: '' }));
        }} />
      {!!children.data?.length && <AppOptionPicker label="الفئة الفرعية" options={children.data}
        value={form.subcategory} disabled={busy} change={(value) => {
          setForm((current) => ({ ...Object.fromEntries(Object.entries(current).filter(([name]) => !name.startsWith('attr_'))),
            subcategory: value }));
        }} />}
      {sell && attributes.data?.map((attribute) => attribute.type === 'select'
        ? <AppOptionPicker key={attribute.id} label={attribute.name} options={attribute.options.map((name) => ({ id: name, name }))}
          value={form['attr_' + attribute.id]} disabled={busy} change={(value) => set('attr_' + attribute.id, value)} />
        : <View key={attribute.id}>{field('attr_' + attribute.id, attribute.name, 200,
          attribute.type === 'number' ? 'decimal-pad' : 'default')}</View>)}
      <AppOptionPicker label="المحافظة" options={governorates.data ?? []} value={form.governorate}
        disabled={busy} change={(value) => setForm((current) => ({ ...current, governorate: value, city: '' }))} />
      <AppOptionPicker label="المدينة" options={cities.data ?? []} value={form.city}
        disabled={busy || !cities.data?.length} change={(value) => set('city', value)} />
      <AppOptionPicker label="الحالة" options={conditions} value={form.condition}
        disabled={busy} change={(value) => set('condition', value)} />
      <AppButton label="السعر عند التواصل" tone={form.onContact ? 'primary' : 'secondary'}
        disabled={busy} onPress={() => set('onContact', form.onContact ? '' : '1')} />
      {!form.onContact && <>
        {field('price', sell ? 'السعر' : 'السعر التقريبي', 16, 'decimal-pad')}
        <AppOptionPicker label="العملة" options={currencies} value={form.currency}
          disabled={busy} change={(value) => set('currency', value)} />
      </>}
      <AppButton label="قابل للتفاوض" tone={form.negotiable ? 'primary' : 'secondary'}
        disabled={busy} onPress={() => set('negotiable', form.negotiable ? '' : '1')} />
      {field('phone', 'رقم الهاتف الظاهر للتواصل، اختياري', 24, 'phone-pad')}
      {field('whatsapp', 'رقم واتساب الظاهر للتواصل، اختياري', 24, 'phone-pad')}
      {oldImages.map((image, index) => <View key={image + index} style={styles.photoRow}>
        <View style={styles.photo}><MarketImage image={image} /></View>
        <AppButton label="حذف الصورة المنشورة" tone="secondary" disabled={busy || online === false}
          onPress={() => Alert.alert('حذف الصورة المنشورة؟', undefined, [
            { text: 'إلغاء', style: 'cancel' },
            { text: 'حذف', style: 'destructive', onPress: () => void removeImage(image) },
          ])} />
      </View>)}
      {images.map((image, index) => <View key={image.uri + index} style={styles.photoRow}>
        <Image source={{ uri: image.uri }} style={styles.photo} accessibilityLabel={`الصورة ${index + 1}`} />
        <AppButton label="إزالة الصورة" tone="secondary" disabled={busy}
          onPress={() => setImages((current) => current.filter((_, position) => position !== index))} />
      </View>)}
      <AppButton label="اختيار صور" icon="images-outline" tone="secondary" disabled={busy || images.length >= imageLimit}
        onPress={() => void chooseImages(false)} />
      <AppButton label="التقاط صورة" icon="camera-outline" tone="secondary" disabled={busy || images.length >= imageLimit}
        onPress={() => void chooseImages(true)} />
      {!existing && <AppButton label="حفظ مسودة الحقول" tone="secondary" disabled={busy} onPress={() => {
        if (editing.current) return;
        editing.current = true;
        setBusy(true);
        void saveListingDraft(userId, form).then(() => {
          client.setQueryData(['private', 'native', userId, 'listing-draft'], form);
          setMessage('حُفظت حقول المسودة على الجهاز. يمكن اختيار الصور مرة أخرى عند استئنافها.');
        }).catch(() => setMessage('تعذّر حفظ المسودة.')).finally(() => { editing.current = false; setBusy(false); });
      }} />}
      <AppButton label={existing ? 'حفظ التعديلات' : 'إرسال الإعلان للمراجعة'}
        disabled={online === false} loading={busy} onPress={() => void publish()} />
    </>}
  </AppScreen>;
}

const styles = StyleSheet.create({
  photoRow: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  photo: { width: 80, height: 64, borderRadius: radius.control },
});
