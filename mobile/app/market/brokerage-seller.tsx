import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { api } from '../../src/api/api';
import { ApiError } from '../../src/api/errors';
import { useAuth } from '../../src/auth/AuthProvider';
import { AppButton } from '../../src/components/AppButton';
import { AppCard } from '../../src/components/AppCard';
import { AppInput } from '../../src/components/AppInput';
import { AppOptionPicker } from '../../src/components/AppOptionPicker';
import { AppScreen } from '../../src/components/AppScreen';
import { AppText } from '../../src/components/AppText';
import { LoadingState } from '../../src/components/ScreenStates';
import { useBrokerageAvailability } from '../../src/features/marketplace/brokerageAvailability';

const types = [{ id: 'AUTO_JOIN', name: 'انضمام تلقائي' }, { id: 'MANUAL_APPROVAL', name: 'موافقة يدوية' }, { id: 'SINGLE_BROKER', name: 'وسيط واحد' }, { id: 'LIMITED', name: 'عدد محدود' }];
const rewards = [{ id: 'FIXED', name: 'مبلغ ثابت' }, { id: 'PERCENTAGE', name: 'نسبة مئوية' }];
const states = [{ id: 'ACTIVE', name: 'نشطة' }, { id: 'SUSPENDED', name: 'معلقة' }];
const blank = { id: '', adId: '', type: 'MANUAL_APPROVAL', rewardType: 'FIXED', rewardValue: '', rewardCurrency: 'YER_ADEN', maxBrokerCount: '', expiresAt: '', state: 'ACTIVE' };
type Row = Record<string, unknown>;
const text = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value) : '';
const nested = (value: unknown): Row => value && typeof value === 'object' ? value as Row : {};

export default function SellerBrokerage() {
  const { state } = useAuth();
  const availability = useBrokerageAvailability();
  if (availability.offline) return <AppScreen><AppText>اتصل بالإنترنت للتحقق من إتاحة الوساطة.</AppText></AppScreen>;
  if (availability.isPending || state.kind === 'checking') return <AppScreen><LoadingState /></AppScreen>;
  if (availability.isError) return <AppScreen><AppButton label="أعد التحقق من الإتاحة" onPress={() => void availability.refetch()} /></AppScreen>;
  if (!availability.data || state.kind !== 'authenticated' || !state.user.canManageListingPublication) return <AppScreen><AppText>إدارة حملات الوساطة غير متاحة حاليًا.</AppText></AppScreen>;
  return <SellerCampaigns key={state.user.id} userId={state.user.id} />;
}

function SellerCampaigns({ userId }: { userId: string }) {
  const { session } = useAuth();
  const cache = useQueryClient();
  const scope = ['private', 'native', userId, 'brokerage'] as const;
  const [form, setForm] = useState<typeof blank>();
  const [selected, setSelected] = useState('');
  const [page, setPage] = useState(1);
  const [reason, setReason] = useState('');
  const [evidenceFor, setEvidenceFor] = useState('');
  const [finalPrice, setFinalPrice] = useState('');
  const [currency, setCurrency] = useState('YER_ADEN');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const campaigns = useQuery({ queryKey: [...scope, 'campaigns/my'], queryFn: ({ signal }) => session.read((token) => api.brokerageRead('campaigns/my', token, signal)) });
  const ads = useQuery({ queryKey: [...scope, 'own-ads'], enabled: !!form && !form.id, queryFn: ({ signal }) => session.read((token) => api.ownAds('approved', token, signal)) });
  const members = useQuery({ queryKey: [...scope, 'members', selected, page], enabled: selected !== '',
    queryFn: ({ signal }) => session.read((token) => api.brokerageRead(`campaigns/${selected}/memberships?page=${page}`, token, signal)) });
  const rows = Array.isArray(campaigns.data) ? campaigns.data : [];
  const memberships = Array.isArray(members.data) ? members.data : [];
  const evidence = useQuery({ queryKey: [...scope, 'evidence', evidenceFor], enabled: evidenceFor !== '',
    queryFn: ({ signal }) => session.read((token) => api.brokerageRead(`memberships/${evidenceFor}/evidence`, token, signal)) });

  function change(key: keyof typeof blank, value: string) {
    setForm((current) => current && ({ ...current, [key]: value }));
  }

  async function send(path: string, body: object, close = false) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await session.mutate((token, signal) => api.brokerageAction(path, body, token, signal));
      if (close) setForm(undefined);
      await cache.invalidateQueries({ queryKey: scope });
    } catch (failure) { setError(failure instanceof ApiError ? failure.message : 'تعذّر تنفيذ الإجراء.'); }
    finally { setBusy(false); lock.current = false; }
  }

  function save() {
    if (!form) return;
    const rewardValue = Number(form.rewardValue);
    const maxBrokerCount = Number(form.maxBrokerCount);
    if ((!form.id && !form.adId) || !form.rewardValue.trim() || !Number.isFinite(rewardValue) || rewardValue < 0 ||
        (form.type === 'LIMITED' && (!Number.isSafeInteger(maxBrokerCount) || maxBrokerCount < 1)) ||
        (form.expiresAt && !/^\d{4}-\d{2}-\d{2}$/.test(form.expiresAt))) {
      setError('تحقق من الإعلان والمكافأة وحد الوسطاء وتاريخ الانتهاء.');
      return;
    }
    void send(form.id ? `campaigns/${form.id}` : 'campaigns', {
      ...(form.id ? { ...(states.some(({ id }) => id === form.state) ? { state: form.state } : {}), expiresAt: form.expiresAt || null } : { adId: form.adId, ...(form.expiresAt ? { expiresAt: form.expiresAt } : {}) }),
      type: form.type, rewardType: form.rewardType, rewardValue, rewardCurrency: form.rewardCurrency,
      ...(form.type === 'LIMITED' ? { maxBrokerCount } : {}),
    }, true);
  }

  return <AppScreen>
    <AppText variant="title" accessibilityRole="header">حملات البائع</AppText>
    {error !== '' && <AppText accessibilityRole="alert">{error}</AppText>}
    <AppButton label="إنشاء حملة" disabled={busy} onPress={() => setForm(blank)} />
    {form && <AppCard>
      <AppText variant="subtitle">{form.id ? 'تعديل الحملة' : 'حملة جديدة'}</AppText>
      {!form.id && <AppOptionPicker label="الإعلان المعتمد" value={form.adId} options={(ads.data ?? []).map((ad) => ({ id: ad.id, name: ad.title }))} change={(value) => change('adId', value)} disabled={busy} allowEmpty={false} />}
      {!form.id && ads.isError && <AppButton label="أعد تحميل إعلاناتك" tone="secondary" onPress={() => void ads.refetch()} />}
      <AppOptionPicker label="نوع الحملة" value={form.type} options={types} change={(value) => change('type', value)} disabled={busy} allowEmpty={false} />
      {form.type === 'LIMITED' && <AppInput label="الحد الأقصى للوسطاء" keyboardType="numeric" value={form.maxBrokerCount} onChangeText={(value) => change('maxBrokerCount', value)} editable={!busy} />}
      <AppOptionPicker label="نوع المكافأة" value={form.rewardType} options={rewards} change={(value) => change('rewardType', value)} disabled={busy} allowEmpty={false} />
      <AppInput label="قيمة المكافأة" keyboardType="decimal-pad" value={form.rewardValue} onChangeText={(value) => change('rewardValue', value)} editable={!busy} />
      <AppInput label="عملة المكافأة" value={form.rewardCurrency} onChangeText={(value) => change('rewardCurrency', value)} editable={!busy} />
      <AppInput label="تاريخ الانتهاء (YYYY-MM-DD)" value={form.expiresAt} onChangeText={(value) => change('expiresAt', value)} editable={!busy} />
      {!!form.id && states.some(({ id }) => id === form.state) && <AppOptionPicker label="الحالة" value={form.state} options={states} change={(value) => change('state', value)} disabled={busy} allowEmpty={false} />}
      <AppButton label="حفظ الحملة" disabled={busy} onPress={save} />
      <AppButton label="إلغاء" tone="secondary" disabled={busy} onPress={() => setForm(undefined)} />
    </AppCard>}
    {campaigns.isPending && <LoadingState />}
    {campaigns.isError && <AppButton label="أعد تحميل الحملات" onPress={() => void campaigns.refetch()} />}
    {rows.map((row) => {
      const id = text(row._id);
      return <AppCard key={id}>
        <AppText variant="subtitle">{text(nested(row.adId).title) || 'حملة وساطة'}</AppText>
        <AppText>{states.find((item) => item.id === row.state)?.name ?? text(row.state)}</AppText>
        <AppButton label="تعديل" tone="secondary" disabled={busy} onPress={() => setForm({ ...blank, id, type: text(row.type), rewardType: text(row.rewardType), rewardValue: text(row.rewardValue), rewardCurrency: text(row.rewardCurrency), expiresAt: text(row.expiresAt).slice(0, 10), maxBrokerCount: text(row.maxBrokerCount), state: text(row.state) })} />
        {row.state === 'ACTIVE' && <AppButton label="تعليق الحملة" tone="secondary" disabled={busy} onPress={() => void send(`campaigns/${id}/suspend`, {})} />}
        <AppButton label="إدارة العضويات" tone="secondary" disabled={busy} onPress={() => { setSelected(id); setPage(1); setReason(''); setEvidenceFor(''); }} />
        {selected === id && <>
          {members.isPending && <LoadingState />}
          {members.isError && <AppButton label="أعد تحميل العضويات" onPress={() => void members.refetch()} />}
          {members.isSuccess && memberships.length === 0 && <AppText>لا توجد عضويات في هذه الصفحة.</AppText>}
          {memberships.map((member) => <AppCard key={text(member._id)}>
            <AppText>{text(nested(nested(member.brokerProfileId).userId).name) || 'وسيط'} · {text(member.state)}</AppText>
            <AppButton label="عرض الأدلة" tone="secondary" disabled={busy} onPress={() => { setEvidenceFor(text(member._id)); setFinalPrice(''); }} />
            {evidenceFor === member._id && <>
              {evidence.isPending && <LoadingState />}
              {evidence.isError && <AppButton label="أعد تحميل الأدلة" onPress={() => void evidence.refetch()} />}
              {Array.isArray(evidence.data) && evidence.data.length === 0 && <AppText>لا توجد أدلة.</AppText>}
              {Array.isArray(evidence.data) && evidence.data.length > 0 && <>
                <AppInput label="السعر النهائي" keyboardType="decimal-pad" value={finalPrice} onChangeText={setFinalPrice} editable={!busy} />
                <AppInput label="عملة السعر" value={currency} onChangeText={setCurrency} editable={!busy} />
                {evidence.data.map((item) => <AppCard key={text(item._id)}>
                  <AppText>{text(nested(item.buyerId).name) || 'المشتري'} · {text(item.state)}</AppText>
                  {item.state === 'VERIFIED' && ['ACTIVE', 'AUTO_ACTIVE'].includes(text(member.state)) && <AppButton label="إنشاء صفقة بهذا الدليل" disabled={busy || !finalPrice.trim() || !Number.isFinite(Number(finalPrice)) || Number(finalPrice) < 0 || !currency.trim()}
                    onPress={() => void send('deals', { adId: text(nested(row.adId)._id), brokerProfileId: text(nested(member.brokerProfileId)._id), buyerId: text(nested(item.buyerId)._id), finalAdPrice: Number(finalPrice), finalAdCurrency: currency.trim(), primaryEvidenceId: text(item._id) })} />}
                </AppCard>)}
              </>}
            </>}
            {member.state === 'REQUEST_SENT' && <>
              <AppButton label="قبول" disabled={busy} onPress={() => void send(`memberships/${text(member._id)}/approve`, {})} />
              <AppInput label="سبب الرفض (اختياري)" value={reason} onChangeText={setReason} editable={!busy} />
              <AppButton label="رفض" tone="secondary" disabled={busy} onPress={() => void send(`memberships/${text(member._id)}/reject`, reason.trim() ? { reason: reason.trim() } : {})} />
            </>}
          </AppCard>)}
          {page > 1 && <AppButton label="السابق" tone="secondary" disabled={busy} onPress={() => setPage(page - 1)} />}
          {memberships.length === 20 && <AppButton label="التالي" tone="secondary" disabled={busy} onPress={() => setPage(page + 1)} />}
        </>}
      </AppCard>;
    })}
  </AppScreen>;
}
