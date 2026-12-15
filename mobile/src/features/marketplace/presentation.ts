import type { AdsPage, Currency } from '../../api/marketplace.ts';

const labels: Record<Currency, string> = {
  YER: 'ر.ي', YER_ADEN: 'ر.ي (عدن)', YER_SANAA: 'ر.ي (صنعاء)', SAR: 'ر.س', USD: '$',
};
const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 });

export function marketMoney(value: number | string | null, currency: Currency | null) {
  if (value === null || !currency) return '';
  const formatted = typeof value === 'number'
    ? numberFormat.format(value) : value.replace(/\B(?=(\d{3})+(?!\d)(?:\.|$))/g, ',');
  return `${formatted} ${labels[currency]}`;
}

export function marketPriceParts(value: number, currency: Currency) {
  return { amount: numberFormat.format(value), currency: labels[currency] };
}

export function publicImage(origin: string | null, candidate: string, variant: 'thumb' | 'full' = 'thumb') {
  if (!origin || !candidate) return null;
  const name = candidate.replace(/^\/?uploads\//, '');
  let pathname = name;
  if (candidate.startsWith('http://') || candidate.startsWith('https://')) {
    try {
      const url = new URL(candidate);
      if (url.origin !== origin || url.username || url.password || url.search || url.hash ||
          !url.pathname.startsWith('/uploads/')) return null;
      pathname = url.pathname.slice('/uploads/'.length);
    } catch {
      return null;
    }
  }
  if (!/^[a-z\d][a-z\d_.-]{0,190}\.(?:jpe?g|png|webp|gif)$/i.test(pathname) || pathname.includes('..')) return null;
  const transformed = variant === 'thumb' && /^(?:category-)?public-[a-z\d-]+\.webp$/i.test(pathname)
    ? pathname.replace(/\.webp$/i, '.thumb.webp') : pathname;
  return `${origin}/uploads/${transformed}`;
}

export function collapsePages(pages: AdsPage[]) {
  const resetAt = pages.findLastIndex((page) => page.page === 1);
  const seen = new Set<string>();
  return pages.slice(Math.max(0, resetAt)).flatMap((page) => page.items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  }));
}

export function auctionTime(endAt: number, now: number) {
  const seconds = Math.max(0, Math.floor((endAt - now) / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((value) => String(value).padStart(2, '0')).join(':');
}
