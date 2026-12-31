import { AppSubpageHeading } from '../../components/AppSubpageHeading';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { Alert, View } from 'react-native';
import { api } from '../../api/api';
import type { DirectoryType } from '../../api/marketplace';
import { storeSocialNames, type StoreSettings, type StoreContact, type StoreBank } from '../../api/store-owner';
import { label, records } from '../../api/commerce';
import { designColor } from '../../api/store-design';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppModal } from '../../components/AppModal';
import { AppNavRow } from '../../components/AppNavRow';
import { AppSwitch } from '../../components/AppSwitch';
import { currencyName } from '../../design/display-format';
import { AppInput } from '../../components/AppInput';
import { LocationMap } from '../../components/LocationMap';
import { AppCard } from '../../components/AppCard';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';
import { prepareImage } from '../../storage/upload-images';
import { MarketImage } from './Cards';

const fields = [
  ['description', 'الوصف', 2000], ['location', 'وصف الموقع', 200],
  ['email', 'البريد العام', 254], ['notificationEmail', 'بريد الإشعارات', 254],
] as const;

const sections = {
  profile: { title: 'هوية النشاط', icon: 'image-outline' },
  location: { title: 'الموقع والتوصيل', icon: 'location-outline' },
  contact: { title: 'التواصل والإشعارات', icon: 'call-outline' },
  categories: { title: 'فئات النشاط', icon: 'grid-outline' },
  bank: { title: 'الحسابات البنكية', icon: 'card-outline' },
} as const;

export function StoreSettingsScreen() {
  const { type } = useLocalSearchParams<{ type: string }>();
  const { state } = useAuth();
  const router = useRouter();
  return <AppScreen standalone>
    <AppSubpageHeading fallback="/market/my-store" title="إعدادات النشاط" />
    {state.kind === 'checking' ? <LoadingState /> : state.kind === 'authenticated' && (type === 'store' || type === 'family-production')
      ? <SettingsLoader key={state.user.id + type} userId={state.user.id} type={type} />
      : <AppText>يلزم تسجيل الدخول بحساب صاحب النشاط.</AppText>}
  </AppScreen>;
}

function SettingsLoader({ type, userId }: { type: DirectoryType; userId: string }) {
  const { session } = useAuth();
  const { online } = useDataState();
  const key = ['private', 'native', userId, 'store-owner', type];
  const profile = useQuery({ queryKey: [...key, 'profile'], enabled: online !== false,
    queryFn: ({ signal }) => session.read((token) => api.ownerStoreProfile(type, token, signal)) });
  const editable = profile.data?.capabilities.customization === true;
  const settings = useQuery({ queryKey: [...key, 'settings'], enabled: online !== false && editable,
    queryFn: ({ signal }) => session.read((token) => api.ownerStoreSettings(type, token, signal)) });
  if (profile.isError || settings.isError || online === false) return <ErrorState title="تعذّر تحميل الإعدادات"
    description="تحقق من الاتصال." onRetry={online === false ? undefined : () => {
      if (profile.isError) void profile.refetch(); else void settings.refetch();
    }} />;
  if (profile.isPending || (editable && settings.isPending)) return <LoadingState />;
  return editable && settings.data ? <SettingsEditor type={type} userId={userId} initial={settings.data}
    multiple={type === 'family-production' || profile.data?.capabilities.multipleContacts === true}
    delivery={profile.data?.delivery === true} /> : <AppText>تخصيص النشاط غير متاح في الباقة الحالية.</AppText>;
}

function SettingsEditor({ type, userId, initial, delivery, multiple }: {
  type: DirectoryType; userId: string; initial: StoreSettings; delivery: boolean; multiple: boolean;
}) {
  const { session } = useAuth();
  const { online } = useDataState();
  const client = useQueryClient();
  const [section, setSection] = useState<keyof typeof sections | null>(null);
  const [base, setBase] = useState(initial);
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const active = useRef(false);
  const geo = ['public', api.origin, 'store-settings-location'];
  const areas = useQuery({ queryKey: [...geo, 'areas'], enabled: online !== false, queryFn: ({ signal }) => api.governorates(signal) });
  const cities = useQuery({ queryKey: [...geo, 'cities', form.governorateId], enabled: online !== false && !!form.governorateId, queryFn: ({ signal }) => api.cities(form.governorateId, signal) });
  const registration = useQuery({ queryKey: ['public', api.origin, 'store-registration', type], enabled: online !== false, queryFn: ({ signal }) => api.storeRegistrationOptions(type, signal) });
  const activity = registration.data?.activities.find((item) => item.activityKey === form.activityKey);
  const allowed = Array.isArray(activity?.allowedCategorySlugs) ? activity.allowedCategorySlugs : [];
  function flatten(items: Record<string, unknown>[]): Record<string, unknown>[] {
    return items.flatMap((item) => [item, ...(Array.isArray(item.children) ? flatten(records(item.children)) : [])]);
  }
  const categories = flatten(registration.data?.categories ?? []);
  function changeBank(index: number, changes: Partial<StoreBank>) {
    setForm((old) => ({ ...old, bankAccounts: old.bankAccounts.map((bank, at) => at === index ? { ...bank, ...changes } : bank) }));
  }
  const changes: Partial<StoreSettings> = Object.fromEntries(Object.entries(form).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(base[key as keyof StoreSettings])));
  function contactChange(key: 'phones' | 'whatsapp', contacts: StoreContact[]) { setForm((current) => ({ ...current, [key]: contacts })); }
  async function media(key: 'logo' | 'cover', remove = false) {
    if (active.current || online === false) return;
    active.current = true;
    setBusy(true);
    setFeedback('');
    try {
      const body = new FormData();
      if (remove) body.set(key, 'remove');
      else {
        const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
        if (picked.canceled) return;
        const image = await prepareImage(picked.assets[0]);
        body.append(key, { uri: image.uri, name: `${key}.jpg`, type: 'image/jpeg' } as unknown as Blob);
      }
      const updated = await session.mutate((token, signal) => api.updateOwnerStoreMedia(type, body, token, signal));
      setBase((old) => ({ ...old, [key]: updated[key] }));
      setForm((old) => ({ ...old, [key]: updated[key] }));
      client.setQueryData(['private', 'native', userId, 'store-owner', type, 'settings'], updated);
      setFeedback('حُفظت صورة النشاط.');
    } catch (error) { setFeedback(error instanceof Error ? error.message : 'تعذّر حفظ الصورة.'); }
    finally { active.current = false; setBusy(false); }
  }
  async function save() {
    if (active.current || online === false || !Object.keys(changes).length) return;
    if (changes.primaryColor !== undefined && !designColor(changes.primaryColor)) { setFeedback('أدخل لونًا صحيحًا بصيغة ‎#RRGGBB.'); return; }
    active.current = true;
    setBusy(true);
    setFeedback('');
    try {
      const updated = await session.mutate((token, signal) => api.updateOwnerStoreSettings(type, changes, token, signal));
      setForm(updated);
      setBase(updated);
      client.setQueryData(['private', 'native', userId, 'store-owner', type, 'settings'], updated);
      setFeedback('حُفظت إعدادات النشاط.');
    } catch (error) { setFeedback(error instanceof Error ? error.message : 'تعذّر حفظ الإعدادات.'); }
    finally { active.current = false; setBusy(false); }
  }
  return <>
    {(Object.keys(sections) as (keyof typeof sections)[]).map((id) => <AppNavRow key={id}
      label={sections[id].title} icon={sections[id].icon} disabled={busy} onPress={() => setSection(id)} />)}
    {!!feedback && <AppText accessibilityRole="alert">{feedback}</AppText>}
    <AppButton label="حفظ الإعدادات" loading={busy} disabled={!Object.keys(changes).length || online === false} onPress={() => void save()} />
    {section && <AppModal open title={sections[section].title} onClose={() => setSection(null)}>
    {section === 'profile' && <AppCard>
      <AppText variant="subtitle">صور النشاط</AppText>
      {(['logo', 'cover'] as const).map((key) => <AppCard key={key}>
        <AppText>{key === 'logo' ? 'الشعار' : 'الغلاف'}</AppText>
        {form[key] ? <View style={{ height: 110 }}><MarketImage image={form[key]} contain /></View> : null}
        <AppButton label={key === 'logo' ? 'اختيار شعار' : 'اختيار غلاف'} tone="secondary" disabled={busy} onPress={() => void media(key)} />
        {form[key] ? <AppButton label="حذف الصورة" tone="secondary" disabled={busy} onPress={() => Alert.alert('حذف الصورة', 'هل تريد حذف هذه الصورة من النشاط؟', [
          { text: 'رجوع', style: 'cancel' }, { text: 'حذف', style: 'destructive', onPress: () => void media(key, true) },
        ])} /> : null}
      </AppCard>)}
    </AppCard>}
    {fields.filter(([key]) => section === (key === 'description' ? 'profile' : key === 'location' ? 'location' : 'contact')).map(([key, label, limit]) => <AppInput key={key} label={label} value={form[key]} maxLength={limit}
      multiline={key === 'description'} editable={!busy} onChangeText={(value) => setForm((current) => ({ ...current, [key]: value }))} />)}
    {section === 'location' && <AppCard>
      <AppText variant="subtitle">موقع النشاط</AppText>
      <AppOptionPicker label="المحافظة" value={form.governorateId} options={areas.data ?? []} disabled={busy}
        change={(governorateId) => setForm({ ...form, governorateId, cityId: '' })} />
      {form.governorateId ? <AppOptionPicker label="المدينة" value={form.cityId} options={cities.data ?? []} disabled={busy}
        change={(cityId) => setForm({ ...form, cityId, ...(cityId ? { customCityName: '' } : {}) })} /> : null}
      {!form.cityId ? <AppInput label="اسم المدينة عند غيابها من القائمة" maxLength={80} value={form.customCityName} editable={!busy}
        onChangeText={(customCityName) => setForm({ ...form, customCityName })} /> : null}
      {(['lat', 'lng'] as const).map((key) => <AppInput key={key} label={key === 'lat' ? 'خط العرض' : 'خط الطول'} value={form[key]}
        maxLength={24} editable={!busy} onChangeText={(value) => setForm({ ...form, [key]: value })} />)}
      <LocationMap lat={form.lat} lng={form.lng} disabled={busy} onSelect={(lat, lng) => setForm((current) => ({ ...current, lat, lng }))} />
      {areas.isError || cities.isError ? <AppButton label="إعادة تحميل بيانات الموقع" tone="secondary" onPress={() => {
        void areas.refetch(); if (form.governorateId) void cities.refetch();
      }} /> : null}
    </AppCard>}
    {section === 'contact' && (['phones', 'whatsapp'] as const).map((key) => <AppCard key={key}>
      <AppText variant="subtitle">{key === 'phones' ? 'أرقام الاتصال' : 'أرقام واتساب'}</AppText>
      {form[key].map((contact, index) => <AppCard key={index}>
        {key === 'phones' ? <AppOptionPicker label="نوع الرقم" allowEmpty={false} disabled={busy} value={contact.type}
          options={[{ id: 'mobile', name: 'جوال' }, { id: 'phone', name: 'هاتف' }]}
          change={(type) => contactChange(key, form[key].map((item, at) => at === index ? { ...item, type: type === 'phone' ? 'phone' : 'mobile' } : item))} /> : null}
        <AppInput label={`الرقم ${index + 1}`} value={contact.value} keyboardType="phone-pad" maxLength={32} editable={!busy}
          onChangeText={(value) => contactChange(key, form[key].map((item, at) => at === index ? { ...item, value } : item))} />
        <AppButton label="إزالة الرقم" tone="secondary" disabled={busy} onPress={() => contactChange(key, form[key].filter((_, at) => index !== at))} />
      </AppCard>)}
      <AppButton label="إضافة رقم" tone="secondary" disabled={busy || form[key].length >= (multiple ? 5 : 1)}
        onPress={() => contactChange(key, [...form[key], { type: key === 'phones' ? 'mobile' : 'whatsapp', value: '' }])} />
    </AppCard>)}
    {section === 'contact' && <AppCard>
      <AppText variant="subtitle">روابط التواصل الاجتماعي</AppText>
      {(Object.keys(storeSocialNames) as (keyof typeof storeSocialNames)[]).map((key) => <AppInput key={key} label={storeSocialNames[key]}
        value={form.social[key]} keyboardType="url" autoCapitalize="none" maxLength={300} editable={!busy}
        onChangeText={(value) => setForm({ ...form, social: { ...form.social, [key]: value } })} />)}
    </AppCard>}
    {section === 'categories' && <AppCard>
      <AppText variant="subtitle">الفئات واللون</AppText>
      <AppInput label="اللون الأساسي للنشاط" value={form.primaryColor} maxLength={7} editable={!busy}
        onChangeText={(primaryColor) => setForm({ ...form, primaryColor })} />
      <AppOptionPicker label="إضافة فئة للنشاط" allowEmpty={false} disabled={busy || !activity}
        options={categories.filter((item) => allowed.includes(item.slug) && !form.selectedCategories.includes(label(item._id))).map((item) => ({ id: label(item._id), name: label(item.name) }))}
        change={(id) => setForm({ ...form, selectedCategories: [...form.selectedCategories, id] })} />
      {form.selectedCategories.map((id) => <AppButton key={id} label={`إزالة ${label(categories.find((item) => item._id === id)?.name) || 'الفئة'}`}
        tone="secondary" disabled={busy} onPress={() => setForm({ ...form, selectedCategories: form.selectedCategories.filter((value) => value !== id) })} />)}
    </AppCard>}
    {section === 'bank' && <AppCard>
      <AppText variant="subtitle">الحسابات البنكية للنشاط</AppText>
      {form.bankAccounts.map((bank, index) => <AppCard key={bank._id ?? `new-${index}`}>
        {([['bankName', 'البنك'], ['accountHolderName', 'صاحب الحساب'], ['accountNumber', 'رقم الحساب']] as const).map(([key, title]) =>
          <AppInput key={key} label={title} value={bank[key]} editable={!busy} maxLength={100} onChangeText={(value) => changeBank(index, { [key]: value })} />)}
        <AppOptionPicker label="العملة" value={bank.currency} allowEmpty={false} disabled={busy}
          options={['YER', 'SAR', 'USD'].map((id) => ({ id, name: currencyName(id) }))} change={(currency) => changeBank(index, { currency: currency as StoreBank['currency'] })} />
        <AppButton label="حذف الحساب من الإعدادات" tone="secondary" disabled={busy} onPress={() => setForm({ ...form, bankAccounts: form.bankAccounts.filter((_, at) => at !== index) })} />
      </AppCard>)}
      <AppButton label="إضافة حساب بنكي" tone="secondary" disabled={busy || form.bankAccounts.length >= 20} onPress={() => setForm({ ...form,
        bankAccounts: [...form.bankAccounts, { bankName: '', accountHolderName: '', accountNumber: '', currency: 'YER' }] })} />
    </AppCard>}
    {section === 'location' && (delivery || form.deliveryAvailable) && <AppSwitch label="التوصيل"
      value={form.deliveryAvailable} disabled={busy} onChange={(deliveryAvailable) => setForm({ ...form, deliveryAvailable })} />}
    {!!feedback && <AppText accessibilityRole="alert">{feedback}</AppText>}
    </AppModal>}
  </>;
}
