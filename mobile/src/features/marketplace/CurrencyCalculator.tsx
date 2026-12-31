import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api/api';
import { convertListingAmount, exchangeCurrencies, exchangeCurrency, type ExchangeCurrency } from '../../api/exchange-rates';
import { AppButton } from '../../components/AppButton';
import { AppInput } from '../../components/AppInput';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppText } from '../../components/AppText';
import { ErrorState, LoadingState } from '../../components/ScreenStates';

export function CurrencyCalculator({ price, currency }: { price: number; currency: string }) {
  const original = exchangeCurrency(currency) ?? 'YER_ADEN';
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(price));
  const [from, setFrom] = useState(original);
  const [to, setTo] = useState<ExchangeCurrency>(original === 'USD' ? 'SAR' : 'USD');
  const query = useQuery({ queryKey: ['public', api.origin, 'exchange-rates'], enabled: open, staleTime: 30_000,
    queryFn: ({ signal }) => api.exchangeRates(signal) });
  const rates = query.data?.rates;
  const output = rates ? convertListingAmount(amount, from, to, rates) : null;
  return <>
    <AppButton layout="compact" label={open ? 'إخفاء حاسبة العملات' : 'تحويل العملة'} icon="swap-horizontal-outline"
      tone="secondary" onPress={() => setOpen(!open)} />
    {open && <>
      <AppText variant="subtitle">حاسبة تحويل العملات</AppText>
      <AppText variant="caption">النتيجة تقديرية. يبقى سعر الإعلان ومبلغ الدفع كما حددهما الخادم.</AppText>
      <AppInput label="المبلغ المراد تحويله" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" maxLength={24} />
      <AppOptionPicker label="من عملة" options={exchangeCurrencies} value={from} allowEmpty={false}
        change={(value) => setFrom(exchangeCurrency(value) ?? original)} />
      <AppOptionPicker label="التحويل إلى" options={exchangeCurrencies} value={to} allowEmpty={false}
        change={(value) => setTo(exchangeCurrency(value) ?? 'USD')} />
      {query.isPending ? <LoadingState /> : query.isError || !rates ? <ErrorState
        title="أسعار الصرف غير متاحة" description="يتطلب التحويل أسعار الشراء والبيع المسجلة لجميع العملات."
        onRetry={() => void query.refetch()} /> : <>
        <AppText variant="label" accessibilityLiveRegion="polite">{output === null ? 'أدخل مبلغًا صحيحًا'
          : output.toLocaleString('ar', { maximumFractionDigits: to === 'USD' || to === 'SAR' ? 2 : 0 }) +
             ' ' + exchangeCurrencies.find(({ id }) => id === to)?.name}</AppText>
        <AppText variant="caption">{query.data?.updatedAt
          ? 'آخر تحديث للأسعار · ' + new Date(query.data.updatedAt).toLocaleString('ar-YE')
          : 'لم يُسجّل تاريخ تحديث للأسعار بعد.'}</AppText>
      </>}
    </>}
  </>;
}
