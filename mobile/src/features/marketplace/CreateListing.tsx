import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, View } from 'react-native';
import { AppIcon } from '../../components/AppIcon';
import { api } from '../../api/api';
import { ApiError } from '../../api/errors';
import { isPublicId, type decodeListingEditor, type DirectoryType } from '../../api/marketplace';
import type { decodeOwnerStore } from '../../api/store-owner';
import { appendImages, type SelectedImage } from '../../storage/upload-images';
import { useAuth } from '../../auth/AuthProvider';
import { AppCard } from '../../components/AppCard';
import { AppButton } from '../../components/AppButton';
import { AppInput } from '../../components/AppInput';
import { LocationMap } from '../../components/LocationMap';
import { CurrencyCalculator } from './CurrencyCalculator';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppScreen } from '../../components/AppScreen';
import { AppSubpageHeading } from '../../components/AppSubpageHeading';
import { AppSwitch } from '../../components/AppSwitch';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { useAppTheme } from '../../design/theme';
import { radius, space } from '../../design/tokens';
import { clearListingDraft, readListingDraft, saveListingDraft, type ListingForm } from './listing-draft';
import { MarketImage } from './Cards';

type ExistingListing = ReturnType<typeof decodeListingEditor>;
type ProductStore = NonNullable<ReturnType<typeof decodeOwnerStore>> & { type: DirectoryType };
const currencies = [
  { id: 'YER_ADEN', name: 'ريال يمني (عدن)' }, { id: 'YER_SANAA', name: 'ريال يمني (صنعاء)' },
  { id: 'SAR', name: 'ريال سعودي' }, { id: 'USD', name: 'دولار' },
];
const conditions = [{ id: 'new', name: 'جديد' }, { id: 'used', name: 'مستعمل' }, { id: 'like_new', name: 'كالجديد' }];
const blank = (adType = ''): ListingForm => ({ adType, currency: 'YER_ADEN', condition: 'used' });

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

export function StoreProductEditorScreen() {
  const { id, type } = useLocalSearchParams<{ id?: string; type?: string }>();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const userId = state.kind === 'authenticated' ? state.user.id : null;
  const activity = type === 'store' || type === 'family-production' ? type : null;
  const enabled = !!userId && !!activity && online !== false;
  const key = ['private', 'native', userId, 'store-owner', activity];
  const store = useQuery({ queryKey: [...key, 'profile'], enabled,
    queryFn: ({ signal }) => session.read((token) => api.ownerStoreProfile(activity!, token, signal)) });
  const product = useQuery({ queryKey: [...key, 'editor', id], enabled: enabled && isPublicId(id) && !!store.data?.active,
    queryFn: ({ signal }) => session.read((token) => api.storeProductEditor(activity!, id!, token, signal)) });
  if (!enabled || !activity || !userId || (id !== undefined && !isPublicId(id)) || store.isError || product.isError) {
    return <AppScreen standalone><ErrorState title="تعذّر فتح نموذج المنتج" description="تحقق من الاتصال وحالة النشاط." /></AppScreen>;
  }
  if (store.isPending || (store.data?.active && id && product.isPending)) return <AppScreen standalone><LoadingState /></AppScreen>;
  if (!store.data?.active || product.data?.archived || product.data?.sold) {
    return <AppScreen standalone><AppText>تعديل هذا المنتج يتطلب نشاطًا واشتراكًا نشطين ومنتجًا غير مؤرشف أو مباع.</AppText></AppScreen>;
  }
  return <Composer key={userId + ':' + activity + ':' + (id ?? 'new')} userId={userId}
    existing={product.data} store={{ ...store.data, type: activity }} />;
}

function Composer({ userId, existing, store }: { userId: string; existing?: ExistingListing; store?: ProductStore }) {
  const { session } = useAuth();
  const { colors } = useAppTheme();
  const { online } = useDataState();
  const router = useRouter();
  const client = useQueryClient();
  const [form, setForm] = useState<ListingForm>(() => existing?.form ?? (store ? { ...blank('sell'), available: '1' } : blank()));
  const [version, setVersion] = useState(existing?.updatedAt ?? '');
  const [images, setImages] = useState<SelectedImage[]>([]);
  const [oldImages, setOldImages] = useState(existing?.images ?? []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [step, setStep] = useState(0);
  const staged = !store;
  const [phoneRequired, setPhoneRequired] = useState(false);
  const editing = useRef(false);
  const set = (key: string, value: string) => setForm((current) => ({ ...current, [key]: value }));
  const category = form.subcategory || form.category;
  const sell = form.adType === 'sell';
  const showAttributes = sell && (!store || store.attributes);
  const imageLimit = Math.max(0, 10 - oldImages.length);
  const key = ['public', api.origin, 'listing-options'];
  const categories = useQuery({ queryKey: [...key, 'categories'], enabled: !store && !!form.adType && online !== false,
    queryFn: ({ signal }) => api.categories(signal) });
  const children = useQuery({ queryKey: [...key, 'children', form.category], enabled: !store && !!form.category && online !== false,
    queryFn: ({ signal }) => api.categoryChildren(form.category, signal) });
  const attributes = useQuery({ queryKey: [...key, 'attributes', category], enabled: showAttributes && !!category && online !== false,
    queryFn: ({ signal }) => api.categoryAttributes(category, signal) });
  const governorates = useQuery({ queryKey: [...key, 'governorates'], enabled: !store && !!form.adType && online !== false,
    queryFn: ({ signal }) => api.governorates(signal) });
  const cities = useQuery({ queryKey: [...key, 'cities', form.governorate], enabled: !store && !!form.governorate && online !== false,
    queryFn: ({ signal }) => api.cities(form.governorate, signal) });
  const draft = useQuery({ queryKey: ['private', 'native', userId, 'listing-draft'],
    queryFn: async () => (await readListingDraft(userId)) ?? null, retry: false, enabled: !existing && !store });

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
    const lat = form.lat?.trim();
    const lng = form.lng?.trim();
    if (!store && (lat || lng) && (!lat || !lng || !(Math.abs(Number(lat)) <= 90) || !(Math.abs(Number(lng)) <= 180))) {
      setStep(0); setMessage('أدخل خط العرض والطول معًا ضمن النطاق الصحيح.'); return;
    }
    if (form.title?.trim().length < 3 || !form.title || !category || (!store && (!form.governorate || !form.city)) ||
        !Number.isFinite(price) || price < 0 || (sell && (!images.length && !oldImages.length || (!form.onContact && price === 0)))) {
      setStep(!form.title || form.title.trim().length < 3 || !category || (!store && (!form.governorate || !form.city)) ? 0 : 1);
      setMessage(store ? 'أكمل العنوان وتصنيف المنتج والصور والسعر عند عرضه.'
        : 'أكمل العنوان والفئة والموقع. يتطلب إعلان البيع صورة وسعرًا عند عرض السعر.');
      return;
    }
    if (showAttributes && attributes.data?.some((attribute) => attribute.required && !form['attr_' + attribute.id]?.trim())) {
      setStep(0); setMessage('أكمل خصائص الفئة المطلوبة قبل النشر.');
      return;
    }
    if (showAttributes && (attributes.isPending || attributes.isError)) {
      setStep(0); setMessage('انتظر تحميل خصائص الفئة قبل نشر الإعلان.');
      return;
    }
    editing.current = true;
    setBusy(true);
    setMessage('');
    setPhoneRequired(false);
    try {
      const formData = new FormData();
      const fields = { title: form.title.trim(), description: form.description ?? '', price: String(price),
        currency: form.currency || 'YER_ADEN', categoryId: category,
        ...(!store ? { governorateId: form.governorate, cityId: form.city, condition: form.condition || 'used' } : {}),
        ...(!existing ? { adType: form.adType } : {}), negotiable: String(form.negotiable === '1'),
        priceOnContact: String(form.onContact === '1') };
      for (const [name, value] of Object.entries(fields)) formData.append(name, value);
      if (!store && lat && lng) { formData.append('lat', lat); formData.append('lng', lng); }
      if (!store && (existing || form.tagNames)) formData.append('tagNames', JSON.stringify([...new Set((form.tagNames ?? '').split(/[,،]/).map((tag) => tag.trim()).filter(Boolean))]));
      if (!store) for (const [name, flag] of [['phone', 'showPhone'], ['whatsapp', 'showWhatsApp']]) {
        if (form[name]?.trim()) { formData.append(flag, 'true'); formData.append(name, form[name].trim()); }
        else if (existing) formData.append(flag, 'false');
      }
      if (store) {
        formData.append('storeProduct', 'true');
        if (existing) {
          formData.append('ownerStoreType', store.type);
          formData.append('expectedProductUpdate', version);
        } else formData.append('storeType', store.type);
        formData.append('isAvailable', String(form.available === '1'));
        if (store.delivery) formData.append('isAvailableForDelivery', String(form.delivery === '1'));
        if (store.inventory) {
          formData.append('inventoryEnabled', String(form.inventory === '1'));
          if (form.inventory === '1') formData.append('stockQuantity', form.stock ?? '');
        }
        if (store.discounts) {
          formData.append('discountEnabled', String(form.discount === '1'));
          if (form.discount === '1') {
            formData.append('discountType', form.discountType || 'percentage');
            formData.append('discountValue', form.discountValue ?? '');
          }
        }
      }
      const values = showAttributes ? attributes.data?.flatMap(({ id }) => form['attr_' + id]?.trim()
        ? [{ attributeId: id, value: form['attr_' + id].trim() }] : []) : undefined;
      if (values?.length || (store?.attributes && existing)) formData.append('attributes', JSON.stringify(values ?? []));
      await appendImages(formData, images);
      await session.mutate((token, signal) => existing
        ? store ? api.updateStoreProduct(store.type, existing.id, formData, token, signal)
          : api.updateListing(existing.id, formData, token, signal) : api.createListing(formData, token, signal));
      void client.invalidateQueries({ queryKey: ['private', 'native', userId, 'own-listings'] });
      if (store) {
        void client.invalidateQueries({ queryKey: ['private', 'native', userId, 'store-owner', store.type] });
        router.back();
      } else if (existing) {
        client.removeQueries({ queryKey: ['private', 'native', userId, 'listing-editor', existing.id] });
        router.dismissTo('/market/my-listings');
      } else {
        try { clearListingDraft(userId); } catch { /* Publication has already succeeded. */ }
        client.setQueryData(['private', 'native', userId, 'listing-draft'], null);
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
      const updated = await session.mutate((token, signal) => store
        ? api.removeStoreProductImage(store.type, existing.id, filename, token, signal)
        : api.removeListingImage(existing.id, filename, token, signal));
      setOldImages(updated.images);
      if (updated && 'updatedAt' in updated && typeof updated.updatedAt === 'string') setVersion(updated.updatedAt);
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
  const title = store ? (existing ? 'تعديل المنتج' : 'إضافة منتج') : existing ? 'تعديل الإعلان' : 'إضافة إعلان';
  const footer = form.adType ? <View style={styles.footer}>
    {staged && step > 0 && <AppButton layout="compact" label="السابق" tone="secondary" disabled={busy} onPress={() => {
      setMessage(''); setStep(step - 1);
    }} />}
    <View style={styles.primary}>
      {staged && step < 2 ? <AppButton label="متابعة" disabled={busy} onPress={() => {
        setMessage(''); setStep(step + 1);
      }} /> : <AppButton label={existing ? 'حفظ التعديلات' : 'إرسال الإعلان للمراجعة'}
        disabled={online === false} loading={busy} onPress={() => void publish()} />}
    </View>
  </View> : null;
  return <AppScreen compact standalone={!!existing || !!store} scrollSection={staged ? step : undefined}
    header={<AppSubpageHeading title={title} fallback="/account" />} footer={footer}>
    {message && <AppText accessibilityRole="alert" color={colors.selected}>{message}</AppText>}
    {phoneRequired && <AppButton label="توثيق الهاتف من الحساب" onPress={() => router.push('/account')} />}
    {!form.adType ? <>
      {([
        { type: 'sell', label: 'بيع غرض', description: 'اعرض سلعة للبيع وحدد سعرها وطريقة التواصل.', icon: 'pricetag-outline' },
        { type: 'order', label: 'طلب غرض', description: 'صف ما تبحث عنه ليتمكن البائعون من التواصل معك.', icon: 'search-outline' },
      ] as const).map(({ type, label, description, icon }) => <Pressable key={type} accessibilityRole="button" accessibilityLabel={label}
        onPress={() => setForm(blank(type))} style={({ pressed }) => [styles.typeOption, {
          backgroundColor: pressed ? colors.pressed : colors.surface, borderColor: colors.border,
        }]}>
        <AppIcon name={icon} color={colors.selected} />
        <View style={styles.primary}><AppText variant="label">{label}</AppText>
          <AppText variant="caption" color={colors.muted}>{description}</AppText></View>
        <AppIcon name="chevron-back-outline" size={16} color={colors.muted} />
      </Pressable>)}
      {draft.data && <AppButton layout="compact" icon="document-text-outline" label="استئناف مسودة الإعلان" tone="secondary" disabled={busy} onPress={() => {
        if (!draft.data || editing.current) return;
        setForm(draft.data.form);
        setImages(draft.data.images);
      }} />}
    </> : <>
      {!existing && !store && <View style={styles.actions}>
        <AppButton layout="compact" label="حفظ المسودة" tone="secondary" disabled={busy} onPress={() => {
          if (editing.current) return;
          editing.current = true;
          setBusy(true);
          void saveListingDraft(userId, form, images).then((saved) => {
            client.setQueryData(['private', 'native', userId, 'listing-draft'], saved);
            setImages(saved.images);
            setMessage('حُفظت المسودة وصورها على الجهاز.');
          }).catch(() => setMessage('تعذّر حفظ المسودة.')).finally(() => { editing.current = false; setBusy(false); });
        }} />
        <AppButton layout="compact" label="تغيير نوع الإعلان" tone="secondary" disabled={busy} onPress={() => Alert.alert('تغيير نوع الإعلان؟', 'سيُعاد فتح اختيار النوع وتُمسح المدخلات الحالية.', [
          { text: 'متابعة التحرير', style: 'cancel' },
          { text: 'تغيير النوع', onPress: () => { setForm(blank()); setImages([]); setStep(0); } },
        ])} />
      </View>}
      {staged && <View style={styles.actions} accessibilityLiveRegion="polite">
        {['المعلومات', 'السعر والصور', 'المراجعة'].map((label, index) =>
          <View key={label} style={[styles.step, { borderColor: step === index ? colors.primary : colors.border }]}>
            <AppText variant="caption" color={step === index ? colors.selected : colors.muted}>{label}</AppText>
          </View>)}
      </View>}
      {(!staged || step === 0) && <>
      <AppCard>
        <AppText variant="subtitle" accessibilityRole="header">معلومات الإعلان</AppText>
        {field('title', 'عنوان الإعلان', 120)}
        {field('description', 'الوصف', 2000)}
        {!store ? <>
          {field('tagNames', 'الوسوم مفصولة بفاصلة', 500)}
        </> : null}
      </AppCard>
      <AppCard>
        <AppText variant="subtitle" accessibilityRole="header">التصنيف والمواصفات</AppText>
        {optionsError && <AppButton label="إعادة تحميل الحقول" tone="secondary" disabled={busy || online === false}
          onPress={() => {
            for (const query of [categories, children, attributes, governorates, cities]) if (query.isError) void query.refetch();
          }} />}
        <AppOptionPicker label={store ? 'تصنيف المنتج' : 'الفئة الرئيسية'} options={store?.categories ?? (categories.data ?? []).filter((option) => option.slug !== 'purchase-orders')}
          value={form.category} disabled={busy} change={(value) => {
            setForm((current) => ({ ...Object.fromEntries(Object.entries(current).filter(([name]) => !name.startsWith('attr_'))),
              category: value, subcategory: '' }));
          }} />
        {!!children.data?.length && <AppOptionPicker label="الفئة الفرعية" options={children.data}
          value={form.subcategory} disabled={busy} change={(value) => {
            setForm((current) => ({ ...Object.fromEntries(Object.entries(current).filter(([name]) => !name.startsWith('attr_'))),
              subcategory: value }));
          }} />}
        {showAttributes && attributes.data?.map((attribute) => attribute.type === 'select'
          ? <AppOptionPicker key={attribute.id} label={attribute.required ? attribute.name + ' · مطلوب' : attribute.name} options={attribute.options.map((name) => ({ id: name, name }))}
            value={form['attr_' + attribute.id]} disabled={busy} change={(value) => set('attr_' + attribute.id, value)} />
          : <View key={attribute.id}>{field('attr_' + attribute.id, attribute.required ? attribute.name + ' · مطلوب' : attribute.name, 200,
            attribute.type === 'number' ? 'decimal-pad' : 'default')}</View>)}
        {!store && <><AppOptionPicker label="المحافظة" options={governorates.data ?? []} value={form.governorate}
          disabled={busy} change={(value) => setForm((current) => ({ ...current, governorate: value, city: '' }))} />
        <AppOptionPicker label="المدينة" options={cities.data ?? []} value={form.city}
          disabled={busy || !cities.data?.length} change={(value) => set('city', value)} />
        <AppOptionPicker label="الحالة" options={conditions} value={form.condition}
          disabled={busy} change={(value) => set('condition', value)} /></>}
      </AppCard>
      {!store && <AppCard>
        <AppText variant="subtitle" accessibilityRole="header">تحديد موقع أدق</AppText>
        <LocationMap lat={form.lat} lng={form.lng} disabled={busy} onSelect={(lat, lng) => setForm((current) => ({ ...current, lat, lng }))} />
        <View style={styles.actions}>
          <View style={styles.coordinate}>{field('lat', 'خط العرض', 24)}</View>
          <View style={styles.coordinate}>{field('lng', 'خط الطول', 24)}</View>
        </View>
      </AppCard>}
      </>}
      {(!staged || step === 1) && <>
      <AppCard>
        <AppText variant="subtitle" accessibilityRole="header">السعر والتواصل والتوفر</AppText>
        <AppSwitch label="السعر عند التواصل" value={!!form.onContact}
          disabled={busy} onChange={(value) => set('onContact', value ? '1' : '')} />
        {!form.onContact && <>
          {field('price', sell ? 'السعر' : 'السعر التقريبي', 16, 'decimal-pad')}
          <AppOptionPicker label="العملة" options={currencies} value={form.currency}
            disabled={busy} change={(value) => set('currency', value)} />
          {Number.isFinite(Number(form.price)) && Number(form.price) > 0 && form.currency &&
            <CurrencyCalculator key={`${form.price}:${form.currency}`} price={Number(form.price)} currency={form.currency} />}
        </>}
        <AppSwitch label="قابل للتفاوض" value={!!form.negotiable}
          disabled={busy} onChange={(value) => set('negotiable', value ? '1' : '')} />
        {!store ? <>
          {field('phone', 'رقم الهاتف الظاهر للتواصل، اختياري', 24, 'phone-pad')}
          {field('whatsapp', 'رقم واتساب الظاهر للتواصل، اختياري', 24, 'phone-pad')}
        </> : <>
          <AppSwitch label="متاح للبيع" value={!!form.available}
            disabled={busy} onChange={(value) => set('available', value ? '1' : '')} />
          {store.delivery && <AppSwitch label="التوصيل متاح" value={!!form.delivery}
            disabled={busy} onChange={(value) => set('delivery', value ? '1' : '')} />}
          {store.inventory && <AppSwitch label="إدارة المخزون" value={!!form.inventory}
            disabled={busy} onChange={(value) => set('inventory', value ? '1' : '')} />}
          {store.inventory && !!form.inventory && field('stock', 'كمية المخزون', 10, 'decimal-pad')}
          {store.discounts && !form.onContact && <AppSwitch label="تفعيل الخصم" value={!!form.discount}
            disabled={busy} onChange={(value) => set('discount', value ? '1' : '')} />}
          {store.discounts && !!form.discount && !form.onContact && <>
            <AppOptionPicker label="نوع الخصم" options={[{ id: 'percentage', name: 'نسبة' }, { id: 'fixed', name: 'مبلغ' }]}
              value={form.discountType || 'percentage'} allowEmpty={false} disabled={busy} change={(value) => set('discountType', value)} />
            {field('discountValue', 'قيمة الخصم', 12, 'decimal-pad')}
          </>}
        </>}
      </AppCard>
      <AppCard>
        <AppText variant="subtitle" accessibilityRole="header">صور الإعلان</AppText>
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
        <View style={styles.actions}>
        <AppButton layout="compact" label="اختيار صور" icon="images-outline" tone="secondary" disabled={busy || images.length >= imageLimit}
          onPress={() => void chooseImages(false)} />
        <AppButton layout="compact" label="التقاط صورة" icon="camera-outline" tone="secondary" disabled={busy || images.length >= imageLimit}
          onPress={() => void chooseImages(true)} />
        </View>
      </AppCard>
      </>}
      {staged && step === 2 && <AppCard>
        <AppText variant="subtitle" accessibilityRole="header">راجع الإعلان</AppText>
        <AppText variant="label">{form.title?.trim() || 'لم يُكتب العنوان بعد'}</AppText>
        {form.description?.trim() ? <AppText>{form.description.trim()}</AppText> : null}
        <AppText color={colors.muted}>{images.length + oldImages.length} صورة</AppText>
        <AppText color={colors.muted}>{form.onContact ? 'السعر عند التواصل'
          : form.price ? `${form.price} ${currencies.find(({ id }) => id === form.currency)?.name ?? ''}` : 'لم يُحدد سعر'}</AppText>
      </AppCard>}
    </>}
  </AppScreen>;
}

const styles = StyleSheet.create({
  typeOption: { direction: 'rtl', flexDirection: 'row', alignItems: 'center', minHeight: 48,
    padding: space.md, gap: space.sm, borderWidth: 1, borderRadius: radius.card },
  actions: { direction: 'rtl', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  step: { flex: 1, alignItems: 'center', paddingBottom: space.sm, borderBottomWidth: 2 },
  footer: { direction: 'rtl', flexDirection: 'row', gap: space.sm, width: '100%', maxWidth: 560 },
  primary: { flex: 1 },
  coordinate: { flex: 1, minWidth: 100 },
  photoRow: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  photo: { width: 80, height: 64, borderRadius: radius.control },
});
