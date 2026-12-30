import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert } from 'react-native';
import { api } from '../../api/api';
import { amount, label, records } from '../../api/commerce';
import { asRecord } from '../../api/contracts';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { Badge } from '../../components/Badge';
import { AppCard } from '../../components/AppCard';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppScreen } from '../../components/AppScreen';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';
import { useDataState } from '../../data/DataProvider';

const types = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const statuses: Record<string, string> = { Pending: 'قيد المراجعة', Approved: 'معتمد', Rejected: 'مرفوض' };
const placements: Record<string, string> = { home: 'الرئيسية', between_ads: 'بين الإعلانات', category: 'الأقسام' };

export function Promotions() {
  const router = useRouter();
  const { ad } = useLocalSearchParams<{ ad?: string }>();
  const { state, session } = useAuth();
  const { online } = useDataState();
  const cache = useQueryClient();
  const user = state.kind === 'authenticated' ? state.user.id : null;
  const enabled = online !== false;
  const scope = ['private', 'native', user, 'promotions'];
  const [adId, setAdId] = useState(typeof ad === 'string' ? ad : '');
  const [planId, setPlanId] = useState('');
  const [draftId, setDraftId] = useState('');
  const [social, setSocial] = useState(false);
  const [receipt, setReceipt] = useState<DocumentPicker.DocumentPickerAsset>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const active = useRef(false);
  const plans = useQuery({ queryKey: ['public', api.origin, 'promotion-plans'], enabled, queryFn: ({ signal }) => api.promotionPlans(signal) });
  const banks = useQuery({ queryKey: ['public', api.origin, 'promotion-banks'], enabled: enabled && !!planId, queryFn: ({ signal }) => api.digitalBanks(signal) });
  const listings = useQuery({ queryKey: [...scope, 'ads'], enabled: enabled && !!user, queryFn: ({ signal }) => session.read((token) => api.ownAds('approved', token, signal)) });
  const requests = useQuery({ queryKey: [...scope, 'history'], enabled: enabled && !!user, queryFn: ({ signal }) => session.read((token) => api.promotionRequests(token, signal)) });
  const drafts = useQuery({ queryKey: [...scope, 'drafts'], enabled: enabled && !!user, queryFn: ({ signal }) => session.read((token) => api.promotionDrafts(token, signal)) });
  const welcome = useQuery({ queryKey: [...scope, 'welcome'], enabled: enabled && !!user, queryFn: ({ signal }) => session.read((token) => api.welcomePromotion(token, signal)) });
  const selected = plans.data?.find((item) => item._id === planId);
  const available = (listings.data ?? []).filter((item) => !item.sold && !item.archived &&
    (!selected?.adServiceType || selected.adServiceType === 'featured' || item.images.length > 0));
  const valid = !!selected && available.some((item) => item.id === adId);
  const total = typeof selected?.finalPrice === 'number' ? selected.finalPrice + (social && !selected.socialPromotionIncluded && typeof selected.socialPromotionPrice === 'number' ? selected.socialPromotionPrice : 0) : undefined;

  async function run(action: () => Promise<void>) {
    if (!enabled || !user || active.current) return;
    active.current = true;
    setBusy(true);
    setMessage('');
    try { await action(); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'تعذر إتمام الطلب.'); }
    finally { active.current = false; setBusy(false); }
  }

  async function save() {
    const draft = await session.mutate((token, signal) => api.savePromotionDraft({ adId, planId, ...(draftId ? { id: draftId } : {}) }, token, signal));
    const id = label(draft._id);
    setDraftId(id);
    return id;
  }

  function submit() {
    if (!valid || !receipt) return;
    Alert.alert('تأكيد طلب الترويج', `${amount(total)} ${label(selected?.currency)}`, [{ text: 'رجوع', style: 'cancel' }, {
      text: 'إرسال', onPress: () => void run(async () => {
        const body = new FormData();
        body.set('draftActionId', draftId || await save());
        body.set('planId', planId);
        body.set('productId', adId);
        body.set('socialPromotionRequested', String(social));
        const file = { uri: receipt.uri, name: receipt.name, type: receipt.mimeType } as unknown as Blob;
        body.append('paymentReceipt', file);
        await session.mutate((token, signal) => api.submitPromotion(body, token, signal));
        setDraftId(''); setPlanId(''); setReceipt(undefined); setSocial(false);
        setMessage('أُرسل الطلب للمراجعة.');
        await cache.invalidateQueries({ queryKey: scope });
      }),
    }]);
  }

  return <AppScreen standalone>
    <AppButton label="رجوع" tone="secondary" onPress={() => router.canGoBack() ? router.back() : router.replace('/account')} />
    <AppText variant="title" accessibilityRole="header">الترويج المدفوع</AppText>
    {!enabled ? <AppText>يلزم الاتصال لإرسال طلبات الترويج ومتابعتها.</AppText> : !user ? <AppButton label="تسجيل الدخول" onPress={() => router.push('/account')} /> : <>
      {plans.isLoading || listings.isLoading ? <LoadingState /> : null}
      {plans.isError || listings.isError ? <ErrorState title="تعذر تحميل الباقات أو الإعلانات" description="حاول مرة أخرى." onRetry={() => void Promise.all([plans.refetch(), listings.refetch()])} /> : null}
      {drafts.isError && <ErrorState title="تعذر تحميل المسودات" description="أعد المحاولة لاسترجاع مسودات الترويج."
        onRetry={() => void drafts.refetch()} />}
      {!!drafts.data?.length && <AppCard>
        <AppText variant="subtitle" accessibilityRole="header">مسودات الترويج</AppText>
        {drafts.data.map((item, index) => {
          const ad = available.find(({ id }) => id === label(item.adId));
          const plan = plans.data?.find((row) => label(row._id) === label(item.planId));
          const title = ad?.title || `المسودة ${index + 1}`;
          return <AppCard key={label(item._id)}>
            <AppText variant="label">{title}</AppText>
            {!!label(plan?.name) && <AppText variant="caption">{label(plan?.name)}</AppText>}
            <AppButton label={`استئناف ${title}`} tone="secondary" disabled={busy} onPress={() => {
              setDraftId(label(item._id)); setAdId(label(item.adId)); setPlanId(label(item.planId)); setSocial(false); setReceipt(undefined);
            }} />
          </AppCard>;
        })}
      </AppCard>}
      {draftId && drafts.data?.some((item) => item._id === draftId) ? <AppButton label="حذف المسودة" tone="secondary" disabled={busy} onPress={() => {
        Alert.alert('حذف مسودة الترويج', 'هل تريد حذف هذه المسودة؟', [{ text: 'رجوع', style: 'cancel' }, { text: 'حذف', style: 'destructive', onPress: () => void run(async () => {
          await session.mutate((token, signal) => api.discardPromotionDraft(draftId, token, signal));
          setDraftId(''); setPlanId(''); setReceipt(undefined); setSocial(false);
          await drafts.refetch();
        }) }]);
      }} /> : null}
      <AppOptionPicker label="باقة الترويج" value={planId} disabled={busy} options={(plans.data ?? []).map((item) => ({ id: label(item._id), name: label(item.name) }))} change={(id) => { setPlanId(id); setDraftId(''); setSocial(false); setReceipt(undefined); }} />
      <AppOptionPicker label="الإعلان" value={adId} disabled={busy} options={available.map((item) => ({ id: item.id, name: item.title }))} change={(id) => { setAdId(id); setDraftId(''); setReceipt(undefined); }} />
      {welcome.isError ? <AppButton label="إعادة التحقق من أهلية الترويج المجاني" tone="secondary" onPress={() => void welcome.refetch()} /> : null}
      {welcome.data?.eligible === true ? <AppCard>
        <AppText>ترويج مجاني لمدة {amount(welcome.data.durationHours)} ساعة · المتاح {amount(welcome.data.remaining)}</AppText>
        <AppButton label="تفعيل الترويج المجاني" disabled={busy || !available.some((item) => item.id === adId)} onPress={() => {
          Alert.alert('تفعيل الترويج المجاني', 'يُستخدم العرض مرة واحدة للحساب.', [{ text: 'رجوع', style: 'cancel' }, { text: 'تفعيل', onPress: () => void run(async () => {
            try {
              const result = await session.mutate((token, signal) => api.activateWelcomePromotion(adId, token, signal));
              setMessage(label(result.message));
            } finally { await Promise.all([welcome.refetch(), listings.refetch()]); }
          }) }]);
        }} />
      </AppCard> : null}
      {selected ? <AppCard>
        <AppText variant="subtitle">{label(selected.name)}</AppText>
        <AppText>{label(selected.description)}</AppText>
        <AppText>مدة الترويج {amount(selected.durationInDays)} يوم</AppText>
        {Array.isArray(selected.adPositions) ? <AppText>{selected.adPositions.map((entry) => placements[label(entry)] ?? label(entry)).filter(Boolean).join(' · ')}</AppText> : null}
        {selected.socialPromotionIncluded ? <AppText>الترويج الاجتماعي مشمول في الباقة.</AppText> : null}
        {!selected.socialPromotionIncluded && Number(selected.socialPromotionPrice) > 0 ? <AppButton tone="secondary" disabled={busy} label={social ? '✓ أضيف الترويج الاجتماعي' : 'إضافة الترويج الاجتماعي'} onPress={() => setSocial(!social)} /> : null}
        <AppText variant="caption">إجمالي الترويج</AppText>
        <AppText variant="title">{amount(total)} {label(selected.currency)}</AppText>
        {banks.isError ? <AppButton label="إعادة تحميل الحسابات البنكية" tone="secondary" onPress={() => void banks.refetch()} /> : null}
        {banks.data?.map((bank) => <AppText key={label(bank._id)}>{label(bank.bankName)} · {label(bank.accountOwner)}
          {Array.isArray(bank.accounts) ? records(bank.accounts).map((row) => `\n${label(row.currency)} · ${label(row.accountNumber)}`).join('') : ''}</AppText>)}
        <AppButton label={receipt?.name ?? 'إرفاق سند الدفع'} tone="secondary" disabled={busy} onPress={() => void run(async () => {
          const result = await DocumentPicker.getDocumentAsync({ type: types, copyToCacheDirectory: true });
          if (result.canceled) return;
          const file = result.assets[0];
          if (!types.includes(file.mimeType ?? '') || !file.size || file.size > 4 * 1024 * 1024) throw new Error('اختر صورة أو PDF بحجم لا يتجاوز 4 ميغابايت.');
          setReceipt(file);
        })} />
        <AppButton label="حفظ المسودة" tone="secondary" disabled={!valid || busy} onPress={() => void run(async () => { await save(); await drafts.refetch(); setMessage('حُفظت المسودة.'); })} />
        <AppButton label="إرسال الطلب للمراجعة" loading={busy} disabled={!valid || !receipt} onPress={submit} />
      </AppCard> : null}
      {message ? <AppText accessibilityRole="alert">{message}</AppText> : null}
      <AppText variant="subtitle" accessibilityRole="header">طلبات الترويج</AppText>
      {requests.isPending && <LoadingState />}
      {requests.isSuccess && requests.data.length === 0 && <AppText>لا توجد طلبات ترويج بعد.</AppText>}
      {requests.isError ? <ErrorState title="تعذر تحميل الطلبات" description="حاول مرة أخرى." onRetry={() => void requests.refetch()} /> : null}
      {requests.data?.map((row) => {
        const campaign = asRecord(row.campaign);
        return <AppCard key={label(row._id)}>
        <AppText variant="label">{label(asRecord(row.plan)?.name)} · {label(asRecord(row.product)?.title)}</AppText>
        <Badge label={statuses[label(row.status)] ?? (label(row.status) || 'حالة غير متاحة')} />
        <AppText variant="subtitle">{amount(row.price)} {label(row.currency)}</AppText>
        <AppText>{label(row.createdAt).slice(0, 10)} {label(row.rejectionReason)}</AppText>
        {campaign?.startsAt ? <AppText>{campaign.isActive && Date.parse(label(campaign.endsAt)) > Date.now() ? 'نشط' : 'مدة الترويج'} · {label(campaign.startsAt).slice(0, 10)} – {label(campaign.endsAt).slice(0, 10)}</AppText> : null}
      </AppCard>;
      })}
    </>}
  </AppScreen>;
}
