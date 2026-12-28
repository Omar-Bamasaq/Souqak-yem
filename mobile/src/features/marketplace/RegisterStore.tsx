import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { api } from '../../api/api';
import { amount, label, records } from '../../api/commerce';
import { asRecord } from '../../api/contracts';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppInput } from '../../components/AppInput';
import { LocationMap } from '../../components/LocationMap';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';

const rows = (value: unknown) => Array.isArray(value) ? records(value) : [];
function categoryTree(items: Record<string, unknown>[]): Record<string, unknown>[] {
  return items.flatMap((item) => [item, ...categoryTree(rows(item.children))]);
}
const fields = { storeName: 'اسم النشاط', slug: 'رابط النشاط', description: 'الوصف', location: 'وصف الموقع', email: 'البريد العام', notificationEmail: 'بريد الإشعارات', lat: 'خط العرض', lng: 'خط الطول' };
const defaults = { storeName: '', slug: '', description: '', location: '', email: '', notificationEmail: '', lat: '', lng: '', activityKey: '', governorateId: '', cityId: '', customCityName: '' };
const fileTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export function RegisterStore() {
  const { type: parameter } = useLocalSearchParams<{ type?: string }>();
  const type = parameter === 'family-production' ? parameter : 'store';
  const draftType = type === 'store' ? 'store_creation' : 'family_production_registration';
  const router = useRouter();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const cache = useQueryClient();
  const user = state.kind === 'authenticated' ? state.user.id : null;
  const enabled = !!user && online !== false;
  const [form, setForm] = useState(defaults);
  const [planId, setPlanId] = useState('');
  const [draftId, setDraftId] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [phones, setPhones] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [receipt, setReceipt] = useState<DocumentPicker.DocumentPickerAsset>();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const running = useRef(false);
  const publicKey = ['public', api.origin, 'store-registration'];
  const privateKey = ['private', 'native', user, 'store-registration'];
  const options = useQuery({ queryKey: [...publicKey, type], enabled, queryFn: ({ signal }) => api.storeRegistrationOptions(type, signal) });
  const drafts = useQuery({ queryKey: [...privateKey, 'drafts'], enabled, queryFn: ({ signal }) => session.read((token) => api.storeRegistrationDrafts(token, signal)) });
  const owner = useQuery({ queryKey: [...privateKey, type], enabled, queryFn: ({ signal }) => session.read((token) => api.ownerStoreProfile(type, token, signal)) });
  const areas = useQuery({ queryKey: [...publicKey, 'areas'], enabled, queryFn: ({ signal }) => api.governorates(signal) });
  const cities = useQuery({ queryKey: [...publicKey, 'cities', form.governorateId], enabled: enabled && !!form.governorateId, queryFn: ({ signal }) => api.cities(form.governorateId, signal) });
  const plan = options.data?.plans.find((row) => row._id === planId);
  const banks = useQuery({ queryKey: [...publicKey, 'banks'], enabled: enabled && Number(plan?.price) > 0, queryFn: ({ signal }) => api.digitalBanks(signal) });
  const rejected = owner.data?.status === 'rejected' ? owner.data : null;
  const activity = options.data?.activities.find((row) => row.activityKey === (rejected?.activityKey || form.activityKey));
  const allowed = Array.isArray(activity?.allowedCategorySlugs) ? activity.allowedCategorySlugs : [];
  const categories = categoryTree(options.data?.categories ?? []).filter((row) => allowed.includes(row.slug));
  const limit = Number(asRecord(plan?.limits)?.maxCategories ?? 0);
  const currentDraft = drafts.data?.find((row) => row.type === draftType);
  const split = (text: string, type: string) => text.split(/[;,،]/).map((value) => value.trim()).filter(Boolean).map((value) => ({ type, value }));

  async function run(task: () => Promise<void>) {
    if (!enabled || running.current) return;
    running.current = true; setBusy(true); setFeedback('');
    try { await task(); } catch (error) { setFeedback(error instanceof Error ? error.message : 'تعذر إتمام العملية.'); }
    finally { running.current = false; setBusy(false); }
  }
  async function save(submit: boolean) {
    const payload = { ...form, storeName: rejected?.name ?? form.storeName, slug: rejected?.slug ?? form.slug,
      activityKey: rejected?.activityKey || form.activityKey, selectedCategories: selected, phones: split(phones, 'mobile'), whatsapp: split(whatsapp, 'whatsapp') };
    const draft = await session.mutate((token, signal) => api.saveStoreRegistrationDraft({ type: draftType, currentStep: 4, planId,
      ...(draftId ? { id: draftId } : {}), data: payload }, token, signal));
    const id = label(draft._id);
    setDraftId(id);
    if (!submit) { await drafts.refetch(); setFeedback('حُفظت مسودة التسجيل.'); return; }
    const data = new FormData();
    for (const [name, value] of Object.entries({ ...payload, planId, storeType: type, draftActionId: id })) {
      if (value !== '') data.append(name, Array.isArray(value) ? JSON.stringify(value) : value);
    }
    if (receipt) data.append('paymentReceipt', { uri: receipt.uri, name: receipt.name, type: receipt.mimeType } as unknown as Blob);
    await session.mutate((token, signal) => api.registerStore(data, token, signal));
    await cache.invalidateQueries({ queryKey: ['private', 'native', user] });
    router.replace({ pathname: '/market/my-store', params: { type } });
  }
  const ready = !!plan && !!selected.length && !!(rejected?.name || form.storeName.trim()) && !!(rejected?.slug || form.slug.trim()) && !!(rejected?.activityKey || form.activityKey) && !!form.notificationEmail.trim() && (!!form.cityId || !!form.customCityName.trim()) && (Number(plan.price) <= 0 || !!receipt);
  return <AppScreen standalone>
    <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/account')} />
    <AppText variant="title">{type === 'store' ? 'تسجيل متجر' : 'تسجيل أسرة منتجة'}</AppText>
    {!user ? <AppButton label="تسجيل الدخول" onPress={() => router.push('/account')} /> : !enabled ? <AppText>يلزم الاتصال لتسجيل النشاط.</AppText> :
      owner.isPending || options.isPending ? <LoadingState /> : owner.isError || options.isError ? <ErrorState title="تعذر تحميل بيانات التسجيل" description="حاول مرة أخرى." onRetry={() => void Promise.all([owner.refetch(), options.refetch()])} /> :
        owner.data && !rejected ? <AppButton label="متابعة النشاط الحالي" onPress={() => router.replace({ pathname: '/market/my-store', params: { type } })} /> : <>
      {drafts.isError && <ErrorState title="تعذّر تحميل مسودة التسجيل"
        description="أعد تحميل المسودة قبل حفظ التسجيل أو إرساله."
        onRetry={() => void drafts.refetch()} />}
      {currentDraft ? <AppButton label="استئناف المسودة" tone="secondary" disabled={busy} onPress={() => {
        const data = asRecord(currentDraft.data);
        setDraftId(label(currentDraft._id)); setPlanId(label(currentDraft.planId));
        setForm({ ...defaults, ...Object.fromEntries(Object.keys(defaults).filter((key) => typeof data?.[key] === 'string').map((key) => [key, data?.[key]])) });
        setSelected(Array.isArray(data?.selectedCategories) ? data.selectedCategories.map(label) : []);
        setPhones(rows(data?.phones).map((item) => label(item.value)).join('، ')); setWhatsapp(rows(data?.whatsapp).map((item) => label(item.value)).join('، '));
      }} /> : null}
      {rejected?.rejection ? <AppText>{rejected.rejection}</AppText> : null}
      <AppOptionPicker label="الباقة" value={planId} disabled={busy} options={options.data.plans.map((row) => ({ id: label(row._id), name: `${label(row.name)} · ${amount(row.finalPrice)} ${label(row.currency)}` }))} change={(id) => { setPlanId(id); setReceipt(undefined); }} />
      {plan ? <AppText>{label(plan.description)} · {amount(plan.durationInDays)} يوم</AppText> : null}
      <AppOptionPicker label="نوع النشاط" value={rejected?.activityKey || form.activityKey} disabled={busy || !!rejected?.activityKey} options={options.data.activities.map((item) => ({ id: label(item.activityKey), name: label(item.nameAr) }))} change={(activityKey) => { setForm({ ...form, activityKey }); setSelected([]); }} />
      {Object.entries(fields).map(([name, title]) => {
        const key = name as keyof typeof fields;
        const locked = !!rejected && (key === 'storeName' || key === 'slug');
        return <AppInput key={key} label={title} value={locked ? (key === 'slug' ? rejected.slug : rejected.name) : form[key]} editable={!busy && !locked} multiline={key === 'description'} onChangeText={(value) => setForm({ ...form, [key]: value })} />;
      })}
      {!rejected ? <AppButton label="تحقق من توفر الرابط" tone="secondary" disabled={busy || !form.slug.trim()} onPress={() => void run(async () => {
        const result = await session.read((token) => api.storeSlugAvailable(form.slug.trim(), type, token));
        setFeedback(result.available ? 'الرابط متاح.' : label(result.error) || 'الرابط مستخدم.');
      })} /> : null}
      <AppOptionPicker label="المحافظة" value={form.governorateId} disabled={busy} options={areas.data ?? []} change={(governorateId) => setForm({ ...form, governorateId, cityId: '' })} />
      {form.governorateId ? <AppOptionPicker label="المدينة" value={form.cityId} disabled={busy} options={cities.data ?? []} change={(cityId) => setForm({ ...form, cityId, customCityName: '' })} /> : null}
      {(areas.isError || cities.isError) && <ErrorState title="تعذّر تحميل بيانات الموقع"
        description="أعد تحميل المحافظات والمدن لإكمال التسجيل."
        onRetry={() => void Promise.all([areas, cities].filter((query) => query.isError).map((query) => query.refetch()))} />}
      {!form.cityId ? <AppInput label="اسم المدينة الأخرى" value={form.customCityName} editable={!busy} onChangeText={(customCityName) => setForm({ ...form, customCityName })} /> : null}
      <LocationMap lat={form.lat} lng={form.lng} disabled={busy} onSelect={(lat, lng) => setForm((current) => ({ ...current, lat, lng }))} />
      <AppInput label="أرقام الهاتف (تفصل بفاصلة)" value={phones} editable={!busy} onChangeText={setPhones} />
      <AppInput label="أرقام واتساب (تفصل بفاصلة)" value={whatsapp} editable={!busy} onChangeText={setWhatsapp} />
      <AppOptionPicker label="إضافة قسم" allowEmpty={false} disabled={busy || (limit > 0 && selected.length >= limit)} options={categories.filter((row) => !selected.includes(label(row._id))).map((row) => ({ id: label(row._id), name: label(row.name) }))} change={(id) => setSelected([...selected, id])} />
      {selected.map((id) => <AppButton key={id} label={`إزالة ${label(categories.find((row) => row._id === id)?.name) || 'القسم'}`} disabled={busy} tone="secondary" onPress={() => setSelected(selected.filter((value) => value !== id))} />)}
      {Number(plan?.price) > 0 ? <AppCard>
        {banks.data?.map((bank) => <AppText key={label(bank._id)}>{label(bank.bankName)} · {label(bank.accountOwner)}{rows(bank.accounts).map((row) => `\n${label(row.currency)} · ${label(row.accountNumber)}`).join('')}</AppText>)}
        <AppButton label={receipt?.name || 'اختيار سند الدفع'} tone="secondary" disabled={busy} onPress={() => void run(async () => {
          const picked = await DocumentPicker.getDocumentAsync({ type: fileTypes, copyToCacheDirectory: true });
          if (picked.canceled) return;
          const file = picked.assets[0];
          if (!fileTypes.includes(file.mimeType ?? '') || (file.size ?? 0) > 4 * 1024 * 1024) throw new Error('اختر صورة أو PDF بحجم لا يتجاوز 4 ميغابايت.');
          setReceipt(file);
        })} />
      </AppCard> : null}
      {feedback ? <AppText accessibilityRole="alert">{feedback}</AppText> : null}
      <AppButton label="حفظ المسودة" tone="secondary" disabled={!plan || busy || !drafts.isSuccess} onPress={() => void run(() => save(false))} />
      <AppButton label="إرسال التسجيل للمراجعة" loading={busy} disabled={!ready || !drafts.isSuccess} onPress={() => void run(() => save(true))} />
    </>}
  </AppScreen>;
}
