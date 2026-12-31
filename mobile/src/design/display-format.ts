const names: Record<string, string> = {
  YER: 'ريال يمني', YER_ADEN: 'ريال يمني (عدن)', YER_SANAA: 'ريال يمني (صنعاء)',
  SAR: 'ريال سعودي', USD: 'دولار أمريكي',
};
const numbers = new Intl.NumberFormat('ar', { maximumFractionDigits: 3 });
const dateOnly = new Intl.DateTimeFormat('ar', { dateStyle: 'medium', calendar: 'gregory' });
const dates = new Intl.DateTimeFormat('ar', { dateStyle: 'medium', timeStyle: 'short', calendar: 'gregory' });

export function currencyName(code: string) {
  return Object.hasOwn(names, code) ? names[code] : 'عملة غير محددة';
}

export function displayNumber(value: number) {
  return numbers.format(value);
}

export function displayMoney(value: number | null, currency: string) {
  return value === null ? '—' : `⁦${displayNumber(value)}⁩ ${currencyName(currency)}`;
}

export function displayDate(value: string | number, withTime = true) {
  const timestamp = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(timestamp) ? (withTime ? dates : dateOnly).format(timestamp) : '';
}
