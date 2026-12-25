import { asRecord } from './contracts.ts';

export const exchangeCurrencies = [
  { id: 'YER_SANAA', name: 'ريال يمني (صنعاء)' },
  { id: 'YER_ADEN', name: 'ريال يمني (عدن)' },
  { id: 'USD', name: 'دولار أمريكي' },
  { id: 'SAR', name: 'ريال سعودي' },
] as const;

export type ExchangeCurrency = typeof exchangeCurrencies[number]['id'];
type Rates = Record<ExchangeCurrency, { buy: number; sell: number }>;

export function exchangeCurrency(value: string): ExchangeCurrency | undefined {
  const code = value === 'YER' ? 'YER_SANAA' : value;
  return exchangeCurrencies.find(({ id }) => id === code)?.id;
}

export function decodeExchangeRates(value: unknown) {
  const data = asRecord(value);
  const rawRates = asRecord(data?.exchangeRatePairs);
  const numbers = (code: Exclude<ExchangeCurrency, 'USD'>) => {
    const raw = asRecord(rawRates?.[code]);
    const buy = Number(raw?.buy);
    const sell = Number(raw?.sell);
    return Number.isFinite(buy) && buy > 0 && Number.isFinite(sell) && sell > 0 ? { buy, sell } : null;
  };
  const sanaa = numbers('YER_SANAA');
  const aden = numbers('YER_ADEN');
  const sar = numbers('SAR');
  const date = typeof data?.exchangeRatesUpdatedAt === 'string' ? Date.parse(data.exchangeRatesUpdatedAt) : NaN;
  const rates: Rates | null = sanaa && aden && sar
    ? { YER_SANAA: sanaa, YER_ADEN: aden, SAR: sar, USD: { buy: 1, sell: 1 } } : null;
  return { rates, updatedAt: Number.isFinite(date) ? date : null };
}

export function convertListingAmount(amount: string, from: ExchangeCurrency, to: ExchangeCurrency, rates: Rates) {
  const numeric = Number(amount);
  if (!Number.isFinite(numeric) || numeric < 0) return null;
  const converted = from === to ? numeric : numeric / rates[from].sell * rates[to].buy;
  return Number.isFinite(converted) ? converted : null;
}
