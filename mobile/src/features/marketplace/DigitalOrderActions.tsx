import { currencyName } from '../../design/display-format';
import { useQuery } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import * as SecureStore from 'expo-secure-store';
import { useRef, useState } from 'react';
import { Alert, Image } from 'react-native';
import { api } from '../../api/api';
import { amount, label, records } from '../../api/commerce';
import { asRecord } from '../../api/contracts';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppInput } from '../../components/AppInput';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppText } from '../../components/AppText';
import { SecurePdfPreview } from './SecurePdfPreview';

type Row = Record<string, unknown>;
type Answer = string | number | boolean | string[];
const rows = (value: unknown) => Array.isArray(value) ? records(value) : [];
const orderAttempts = new Set<string>();

export function DigitalOrderForm({ service: initialService, userId, completed }: { service?: Row; userId: string; completed: (id: string) => void }) {
  const { session } = useAuth();
  const [service, setService] = useState(initialService);
  const [draftId, setDraftId] = useState('');
  const [form, setForm] = useState({ serviceName: '', serviceUrl: '', whatsappNumber: '', customerNotes: '', customerInfo: '', quantity: String(service?.minimumQuantityEnabled === false ? 1 : service?.minimumQuantity ?? 1), sectionId: '', packageId: '' });
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const slot = `digital.order.${userId}.${label(service?._id) || 'custom'}`;
  const drafts = useQuery({ queryKey: ['private', 'native', userId, 'digital-drafts'], enabled: !!service,
    queryFn: ({ signal }) => session.read((token) => api.digitalDrafts(token, signal)) });
  const priorDraft = drafts.data?.find((row) => row.serviceId === service?._id);
  const feeBands = useQuery({ queryKey: ['public', api.origin, 'digital-fees'], enabled: !!service, queryFn: ({ signal }) => api.digitalFeeBands(signal) });
  const pickedSection = rows(service?.sections).find((row) => row._id === form.sectionId);
  const pickedPackage = rows(service?.packages).find((row) => row.id === form.packageId);
  const rawSubtotal = service?.pricingType === 'PACKAGE' ? pickedPackage?.price :
    service?.pricingType === 'UNIT' ? Number(pickedSection?.unitPrice ?? service.unitPrice) * Number(form.quantity) : service?.unitPrice;
  const subtotal = typeof rawSubtotal === 'number' && Number.isFinite(rawSubtotal) ? Number(rawSubtotal.toFixed(2)) : undefined;
  const currency = label(pickedPackage?.currency ?? service?.currency);
  const fee = subtotal === undefined ? undefined : feeBands.data?.find((band) => band.currency === currency && subtotal >= Number(band.minimumAmount) && subtotal <= Number(band.maximumAmount))?.feeAmount;
  const visibleAnswers: Record<string, Answer> = {};
  const resolved: Record<string, unknown> = {};
  const fields = rows(service?.formSchema).sort((a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0)).filter((field) => {
    const condition = asRecord(field.when);
    if (condition) {
      const key = label(condition.fieldId);
      if (!Object.hasOwn(resolved, key)) return false;
      const actual = resolved[key];
      const expected = condition.value;
      const contains = Array.isArray(actual) ? actual.includes(expected) : typeof actual === 'string' && typeof expected === 'string' && actual.includes(expected);
      if (!(condition.operator === 'EQUALS' ? actual === expected : condition.operator === 'NOT_EQUALS' ? actual !== expected : condition.operator === 'CONTAINS' ? contains : !contains)) return false;
    }
    const id = label(field.id);
    if (!id) return false;
    if (Object.hasOwn(answers, id)) visibleAnswers[id] = answers[id];
    const value = answers[id] ?? field.defaultValue;
    if (value !== undefined) resolved[id] = value;
    return true;
  });
  const input = (key: keyof typeof form, title: string) => <AppInput label={title} value={form[key]} editable={!working} onChangeText={(value) => setForm((prev) => ({ ...prev, [key]: value }))} />;
  async function submit(action: 'submit' | 'save' | 'resume') {
    if (orderAttempts.has(slot)) return;
    orderAttempts.add(slot);
    setWorking(true);
    setError('');
    try {
      if (action === 'resume' && priorDraft) {
        const draft = await session.read((token) => api.resumeDigitalDraft(label(priorDraft._id), token));
        const data = asRecord(draft.data) ?? {};
        const version = await api.digitalServiceVersion(label(draft.serviceId), Number(data.serviceVersion));
        setService(version);
        setDraftId(label(draft._id));
        setForm((old) => ({ ...old, quantity: String(data.quantity ?? 1), sectionId: label(draft.sectionId), packageId: label(data.packageId), whatsappNumber: label(data.whatsappNumber) }));
        setAnswers((asRecord(data.answers) ?? {}) as Record<string, Answer>);
        return;
      }
      if (action === 'save' && service) {
        const draft = await session.mutate((token, signal) => api.saveDigitalDraft({ ...(draftId ? { id: draftId } : {}), serviceId: service._id,
          ...(form.sectionId ? { sectionId: form.sectionId } : {}), data: { quantity: service.pricingType === 'UNIT' ? Number(form.quantity) : 1,
            serviceVersion: service.serviceVersion, formSchemaVersion: service.formSchemaVersion, whatsappNumber: form.whatsappNumber,
            ...(form.packageId ? { packageId: form.packageId } : {}), answers: visibleAnswers } }, token, signal));
        setDraftId(label(draft._id));
        await drafts.refetch();
        setError('حُفظت المسودة.');
        return;
      }
      let key = await SecureStore.getItemAsync(slot);
      if (!key) {
        key = `native-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
        await SecureStore.setItemAsync(slot, key);
      }
      const common = { whatsappNumber: form.whatsappNumber, customerNotes: form.customerNotes, idempotencyKey: key };
      const body = service ? { ...common, orderType: 'catalog', serviceId: service._id, quantity: service.pricingType === 'UNIT' ? Number(form.quantity) : 1,
        serviceVersion: service.serviceVersion, formSchemaVersion: service.formSchemaVersion, answers: visibleAnswers, customerInfo: form.customerInfo,
        ...(form.sectionId ? { sectionId: form.sectionId } : {}), ...(form.packageId ? { packageId: form.packageId } : {}), ...(draftId ? { draftActionId: draftId } : {}) }
        : { ...common, orderType: 'custom', serviceName: form.serviceName, serviceUrl: form.serviceUrl };
      const result = await session.mutate((token, signal) => api.createDigitalOrder(body, token, signal));
      await SecureStore.deleteItemAsync(slot);
      completed(label(result._id));
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'تعذر إرسال الطلب.'); }
    finally { orderAttempts.delete(slot); setWorking(false); }
  }
  return <>
    {priorDraft && !draftId ? <AppButton label="استئناف المسودة المحفوظة" tone="secondary" disabled={working} onPress={() => void submit('resume')} /> : null}
    {!service ? <>{input('serviceName', 'اسم الخدمة')}{input('serviceUrl', 'رابط الخدمة')}</> : <>
      {service.pricingType === 'UNIT' && rows(service.sections).length ? <AppOptionPicker label="القسم" value={form.sectionId} allowEmpty={false} options={rows(service.sections).map((row) => ({ id: label(row._id), name: label(row.name) }))} change={(sectionId) => setForm({ ...form, sectionId })} /> : null}
      {service.pricingType === 'PACKAGE' ? <AppOptionPicker label="الباقة" value={form.packageId} allowEmpty={false} options={rows(service.packages).filter((row) => row.isActive !== false).map((row) => ({ id: label(row.id), name: label(row.name) }))} change={(packageId) => setForm({ ...form, packageId })} /> : null}
      {service.pricingType === 'UNIT' ? input('quantity', 'الكمية') : null}
      {label(service.customerInfoLabel) ? input('customerInfo', label(service.customerInfoLabel)) : null}
      {fields.map((field) => {
        const id = label(field.id);
        const title = label(field.label);
        const current = resolved[id];
        const update = (value: Answer) => setAnswers((previous) => ({ ...previous, [id]: value }));
        const options = rows(field.options).filter((row) => row.isActive !== false).map((row) => ({ id: label(row.value), name: label(row.label) }));
        if (field.type === 'BOOLEAN') return <AppOptionPicker key={id} label={title} allowEmpty={false} value={typeof current === 'boolean' ? String(current) : ''} options={[{ id: 'true', name: 'نعم' }, { id: 'false', name: 'لا' }]} change={(value) => update(value === 'true')} />;
        if (field.type === 'SELECT') return <AppOptionPicker key={id} label={title} options={options} value={label(current)} change={update} />;
        if (field.type === 'MULTI_SELECT') {
          const selected = Array.isArray(current) ? current : [];
          return <AppText key={id}>{title}{options.map((option) => <AppText key={option.id} accessibilityRole="checkbox" accessibilityState={{ checked: selected.includes(option.id) }} onPress={() => update(selected.includes(option.id) ? selected.filter((item) => item !== option.id) : [...selected, option.id])}> {selected.includes(option.id) ? '☑' : '☐'} {option.name} </AppText>)}</AppText>;
        }
        return <AppInput key={id} label={title} value={typeof current === 'number' ? String(current) : label(current)} multiline={field.type === 'TEXTAREA'} editable={!working} onChangeText={(value) => update(field.type === 'NUMBER' && value.trim() && Number.isFinite(Number(value)) ? Number(value) : value)} />;
      })}
    </>}
    {input('whatsappNumber', 'رقم واتساب')}{input('customerNotes', 'ملاحظات')}
    {subtotal !== undefined && typeof fee === 'number' ? <AppText>السعر التقديري {amount(subtotal)} · الرسوم {amount(fee)} · الإجمالي {amount(subtotal + fee)} {currencyName(currency)}</AppText> : null}
    {error ? <AppText accessibilityRole="alert">{error}</AppText> : null}
    {service ? <AppButton label="حفظ المسودة" tone="secondary" disabled={working} onPress={() => void submit('save')} /> : null}
    <AppButton label="إرسال الطلب" disabled={!/^\d{9}$/.test(form.whatsappNumber) || (!service && !form.serviceName.trim())} loading={working} onPress={() => void submit('submit')} />
  </>;
}

export function DigitalPaymentActions({ item, completed }: { item: Row; completed: () => Promise<unknown> }) {
  const { session } = useAuth();
  const active = useRef(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<DocumentPicker.DocumentPickerAsset>();
  const [preview, setPreview] = useState<{ pdf: boolean; data: string }>();
  const accepting = item.status === 'QUOTE_OFFERED';
  const payable = item.status === 'AWAITING_PAYMENT' || item.status === 'PAYMENT_NEEDS_CORRECTION';
  const banks = useQuery({ queryKey: ['public', api.origin, 'digital-bank-accounts'], enabled: payable, queryFn: ({ signal }) => api.digitalBanks(signal) });
  async function act() {
    if (active.current || (!accepting && (!payable || !receipt))) return;
    active.current = true;
    setWorking(true);
    setError('');
    try {
      const id = label(item._id);
      if (accepting) await session.mutate((token, signal) => api.acceptDigitalQuote(id, token, signal));
      else if (receipt) {
        const form = new FormData();
        form.append('paymentReceipt', { uri: receipt.uri, name: receipt.name, type: receipt.mimeType } as unknown as Blob);
        await session.mutate((token, signal) => api.digitalPayment(id, form, token, signal));
        setReceipt(undefined);
      }
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'تعذر إتمام العملية.'); }
    finally { await completed(); active.current = false; setWorking(false); }
  }
  async function pick() {
    try {
      const types = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
      const result = await DocumentPicker.getDocumentAsync({ type: types, copyToCacheDirectory: true });
      if (result.canceled) return;
      const file = result.assets[0];
      if (!types.includes(file.mimeType ?? '') || !file.size || file.size > 4 * 1024 * 1024) throw new Error();
      setError('');
      setReceipt(file);
    } catch { setReceipt(undefined); setError('اختر صورة أو PDF بحجم لا يتجاوز 4 ميغابايت.'); }
  }
  return <>
    {[item.paymentReceipt, ...rows(item.previousPaymentReceipts).map((row) => row.path)].map(label).filter(Boolean).map((receiptPath, index) => <AppButton key={receiptPath} label={index === 0 ? 'معاينة سند الدفع' : `معاينة سند سابق ${index}`} disabled={working} tone="secondary" onPress={() => {
      setError(''); setPreview(undefined); setWorking(true);
      void session.read((token) => api.digitalReceipt(label(item._id), receiptPath.replace(/^receipts\//, ''), token)).then(setPreview)
        .catch(() => setError('تعذرت معاينة السند.')).finally(() => setWorking(false));
    }} />)}
    {preview?.pdf ? <SecurePdfPreview data={preview.data} close={() => setPreview(undefined)} /> : preview ? <>
      <Image source={{ uri: preview.data }} accessibilityLabel="سند الدفع" resizeMode="contain" style={{ width: '100%', height: 240 }} />
      <AppButton label="إغلاق معاينة السند" tone="secondary" onPress={() => setPreview(undefined)} />
    </> : null}
    {payable ? <>
      {banks.isError ? <AppButton label="إعادة تحميل الحسابات البنكية" onPress={() => void banks.refetch()} tone="secondary" /> : null}
      {banks.data?.map((bank) => <AppText key={label(bank._id)}>{label(bank.bankName)} · {label(bank.accountOwner)}
        {rows(bank.accounts).map((row) => `\n${label(row.currency)} · ${label(row.accountNumber)}`).join('')}</AppText>)}
      <AppButton label={receipt?.name ?? 'اختيار سند الدفع'} disabled={working} onPress={() => void pick()} tone="secondary" />
    </> : null}
    {error ? <AppText accessibilityRole="alert">{error}</AppText> : null}
    {accepting || payable ? <AppButton label={accepting ? 'قبول عرض السعر' : 'إرسال سند الدفع'} disabled={payable && !receipt} loading={working} onPress={() => {
      if (!accepting) { void act(); return; }
      Alert.alert('قبول عرض السعر', 'سيُنقل الطلب إلى مرحلة الدفع بعد القبول.', [
        { text: 'إلغاء', style: 'cancel' }, { text: 'قبول العرض', onPress: () => void act() },
      ]);
    }} /> : null}
  </>;
}
