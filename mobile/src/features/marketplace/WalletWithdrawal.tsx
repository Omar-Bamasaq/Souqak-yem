import { currencyName } from '../../design/display-format';
import { useQuery } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import * as SecureStore from 'expo-secure-store';
import { useState } from 'react';
import { Alert } from 'react-native';
import { api } from '../../api/api';
import { amount, label } from '../../api/commerce';
import { ApiError } from '../../api/errors';
import { useAuth } from '../../auth/AuthProvider';
import { AppButton } from '../../components/AppButton';
import { AppInput } from '../../components/AppInput';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppText } from '../../components/AppText';
import { useDataState } from '../../data/DataProvider';

const methods = [{ id: 'bank_account', name: 'حساب بنكي' }, { id: 'exchange_transfer', name: 'حوالة صرافة' }];
const types = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const active = new Set<string>();

export function WalletWithdrawal({ userId, balances, completed }: {
  userId: string; balances: Awaited<ReturnType<typeof api.wallet>>; completed: () => void;
}) {
  const { session } = useAuth();
  const { online } = useDataState();
  const [fields, setFields] = useState({ amount: '', currency: '', receiptType: 'bank_account', bankName: '', accountName: '', accountNumber: '', accountCurrency: '', phoneNumber: '', governorateId: '', cityId: '' });
  const [accountId, setAccountId] = useState('');
  const [adding, setAdding] = useState(false);
  const [document, setDocument] = useState<DocumentPicker.DocumentPickerAsset>();
  const [message, setMessage] = useState('');
  const [working, setWorking] = useState(false);
  const bank = fields.receiptType === 'bank_account';
  const enabled = online !== false;
  const slot = `wallet.withdrawal.${userId}`;
  const accounts = useQuery({ queryKey: ['private', 'native', userId, 'withdrawal-accounts'], enabled,
    queryFn: ({ signal }) => session.read((token) => api.withdrawalAccounts(token, signal)) });
  const names = useQuery({ queryKey: ['public', api.origin, 'withdrawal-bank-names'], enabled,
    queryFn: ({ signal }) => api.digitalBanks(signal) });
  const areas = useQuery({ queryKey: ['public', api.origin, 'withdrawal-areas'], enabled: enabled && !bank, queryFn: ({ signal }) => api.governorates(signal) });
  const cities = useQuery({ queryKey: ['public', api.origin, 'withdrawal-cities', fields.governorateId], enabled: enabled && !bank && !!fields.governorateId,
    queryFn: ({ signal }) => api.cities(fields.governorateId, signal) });
  const balance = balances.find((row) => row.currency === fields.currency)?.availableBalance;
  const chosen = accounts.data?.find((row) => row._id === accountId);
  const currencies = balances.map((row) => ({ id: label(row.currency), name: currencyName(label(row.currency)) })).filter((row) => !!row.id);
  const configuredBanks = [...new Set((names.data ?? []).map((row) => label(row.bankName)).filter(Boolean))].map((name) => ({ id: name, name }));
  const input = (key: keyof typeof fields, title: string) => <AppInput label={title} value={fields[key]} editable={!working} onChangeText={(value) => setFields((prev) => ({ ...prev, [key]: value }))} />;

  async function perform(action: 'submit' | 'recover' | 'account') {
    if (!enabled || active.has(slot)) return;
    active.add(slot);
    setWorking(true);
    setMessage('');
    try {
      if (action === 'account') {
        const body = { bankName: fields.bankName, accountName: fields.accountName, accountNumber: fields.accountNumber, accountCurrency: fields.accountCurrency };
        const saved = await session.mutate((token, signal) => api.createWithdrawalAccount(body, token, signal));
        await accounts.refetch();
        setAccountId(label(saved._id));
        setAdding(false);
        return;
      }
      let key = await SecureStore.getItemAsync(slot);
      if (action === 'recover') {
        if (!key) { setMessage('لا توجد محاولة سحب محفوظة على هذا الجهاز.'); return; }
        await session.read((token) => api.withdrawalResult(key!, token));
      } else {
        if (!key) {
          key = `native-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
          await SecureStore.setItemAsync(slot, key);
        }
        const body = new FormData();
        const payload = bank && chosen ? { amount: fields.amount, currency: fields.currency, receiptType: fields.receiptType,
          bankName: label(chosen.bankName), accountName: label(chosen.accountName), accountNumber: label(chosen.accountNumber),
          accountCurrency: label(chosen.accountCurrency), phoneNumber: 'N/A' } : { ...fields, accountNumber: 'N/A', accountCurrency: fields.currency };
        for (const [name, value] of Object.entries(payload)) body.append(name, value);
        body.append('idempotencyKey', key);
        if (document) body.append('identityImage', { uri: document.uri, name: document.name, type: document.mimeType } as unknown as Blob);
        await session.mutate((token, signal) => api.withdraw(body, token, signal));
      }
      await SecureStore.deleteItemAsync(slot);
      completed();
    } catch (error) {
      setMessage(action === 'recover' && error instanceof ApiError && error.status === 404
        ? 'لم تُسجل نتيجة بعد. أعد إرسال نفس بيانات السحب للتحقق من النتيجة.'
        : error instanceof Error ? error.message : 'تعذر إتمام العملية.');
    } finally { active.delete(slot); setWorking(false); }
  }

  async function pick() {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: types, copyToCacheDirectory: true });
      if (result.canceled) return;
      const file = result.assets[0];
      if (!types.includes(file.mimeType ?? '') || !file.size || file.size > 5 * 1024 * 1024) throw new Error();
      setDocument(file);
      setMessage('');
    } catch { setMessage('اختر صورة هوية أو PDF بحجم لا يتجاوز 5 ميغابايت.'); }
  }

  const valid = Number(fields.amount) > 0 && !!fields.currency && (bank ? !!chosen && !adding :
    !!fields.bankName.trim() && !!fields.accountName.trim() && !!fields.phoneNumber.trim() && !!fields.governorateId && !!fields.cityId);
  return <>
    <AppOptionPicker label="طريقة الاستلام" value={fields.receiptType} options={methods} allowEmpty={false} disabled={working} change={(receiptType) => setFields({ ...fields, receiptType })} />
    <AppOptionPicker label="عملة السحب" value={fields.currency} options={currencies} disabled={working} change={(currency) => setFields({ ...fields, currency })} />
    {fields.currency ? <AppText>المتاح {amount(balance)} {currencyName(fields.currency)}</AppText> : null}
    {input('amount', 'المبلغ')}
    {bank ? <>
      {accounts.isError ? <AppButton label="إعادة تحميل الحسابات" tone="secondary" onPress={() => void accounts.refetch()} /> : null}
      <AppOptionPicker label="الحساب البنكي" value={accountId} disabled={working} options={(accounts.data ?? []).map((row) => ({ id: label(row._id), name: `${label(row.bankName)} · ${label(row.accountNumber)} · ${label(row.accountCurrency)}` }))} change={setAccountId} />
      <AppButton label={adding ? 'إلغاء إضافة الحساب' : 'إضافة حساب بنكي'} tone="secondary" disabled={working} onPress={() => setAdding(!adding)} />
      {adding ? <>
        <AppOptionPicker label="البنك" value={fields.bankName} options={configuredBanks} change={(bankName) => setFields({ ...fields, bankName })} />
        {input('accountName', 'اسم صاحب الحساب')}{input('accountNumber', 'رقم الحساب')}
        <AppOptionPicker label="عملة الحساب" value={fields.accountCurrency} options={['YER_ADEN', 'YER_SANAA', 'SAR', 'USD'].map((id) => ({ id, name: id }))} change={(accountCurrency) => setFields({ ...fields, accountCurrency })} />
        <AppButton label="حفظ الحساب" loading={working} disabled={!enabled || !fields.bankName || !fields.accountName || !fields.accountNumber || !fields.accountCurrency} onPress={() => void perform('account')} />
      </> : null}
    </> : <>
      <AppOptionPicker label="شركة الصرافة" value={fields.bankName} options={configuredBanks} change={(bankName) => setFields({ ...fields, bankName })} />
      {input('bankName', 'اسم الصرافة')}{input('accountName', 'اسم المستلم')}{input('phoneNumber', 'رقم الهاتف')}
      <AppOptionPicker label="المحافظة" value={fields.governorateId} options={areas.data ?? []} change={(governorateId) => setFields({ ...fields, governorateId, cityId: '' })} />
      <AppOptionPicker label="المدينة" value={fields.cityId} options={cities.data ?? []} change={(cityId) => setFields({ ...fields, cityId })} />
    </>}
    <AppButton label={document?.name ?? 'إرفاق الهوية عند الحاجة'} tone="secondary" disabled={working} onPress={() => void pick()} />
    {document ? <AppButton label="إزالة المرفق" tone="secondary" disabled={working} onPress={() => setDocument(undefined)} /> : null}
    {message ? <AppText accessibilityRole="alert">{message}</AppText> : null}
    <AppButton label="إرسال طلب السحب" loading={working} disabled={!enabled || !valid} onPress={() => Alert.alert('تأكيد السحب', `${fields.amount} ${currencyName(fields.currency)}`, [
      { text: 'رجوع', style: 'cancel' }, { text: 'تأكيد', onPress: () => void perform('submit') },
    ])} />
    <AppButton label="استرجاع نتيجة آخر محاولة" tone="secondary" disabled={!enabled || working} onPress={() => void perform('recover')} />
  </>;
}
