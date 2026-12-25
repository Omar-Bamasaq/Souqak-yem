import { asRecord } from './contracts.ts';
import { decodeOwnAd, type DirectoryType } from './marketplace.ts';

export type OwnerQuickEdit = {
  ownerStoreType: DirectoryType; expectedProductUpdate: string;
  price?: number; isAvailable?: boolean; inventoryEnabled?: true; stockQuantity?: number;
  discountEnabled?: boolean; discountType?: 'fixed' | 'percentage'; discountValue?: number;
};

const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;

export function decodeOwnerStore(value: unknown) {
  if (value === null) return null;
  const store = asRecord(value);
  if (typeof store?.storeName !== 'string' || typeof store.status !== 'string') throw new Error('Invalid store profile');
  const capabilities = asRecord(store.capabilities);
  return { name: store.storeName, slug: typeof store.slug === 'string' ? store.slug : '',
    status: store.status, active: store.effectiveStatus === 'active',
    renewalPending: Boolean(store.pendingRenewal),
    rejection: typeof store.rejectedReason === 'string' ? store.rejectedReason : '',
    inventory: capabilities?.inventory === true, discounts: capabilities?.discounts === true };
}

export function decodeOwnerOverview(value: unknown) {
  const data = asRecord(value);
  const products = count(data?.products);
  const available = count(data?.available);
  if (products === null || available === null) throw new Error('Invalid owner overview');
  return {
    products, available, lowStock: count(data?.lowStock), threshold: count(data?.lowStockThreshold),
    needsAction: count(data?.needsAction), sales: Array.isArray(data?.sales) ? data.sales.flatMap((raw) => {
      const row = asRecord(raw);
      return typeof row?.currency === 'string' && typeof row.total === 'number' && Number.isFinite(row.total)
        ? [{ currency: row.currency, total: row.total }] : [];
    }) : null,
  };
}

export function decodeOwnerProducts(value: unknown) {
  const data = asRecord(value);
  const page = count(data?.page);
  const pages = count(data?.pages);
  if (!page || !pages || !Array.isArray(data?.products)) throw new Error('Invalid owner products');
  return { page, pages, products: data.products.map((row) => {
    const product = decodeOwnAd(row);
    const raw = asRecord(row);
    const category = asRecord(raw?.categoryId)?.name;
    return { ...product, category: typeof category === 'string' ? category : '', visible: raw?.isVisible !== false,
      updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : '',
      rawPrice: typeof raw?.price === 'number' && Number.isFinite(raw.price) ? raw.price : null,
      discountEnabled: raw?.discountEnabled === true,
      discountType: raw?.discountType === 'fixed' ? 'fixed' as const : 'percentage' as const,
      discountValue: typeof raw?.discountValue === 'number' ? raw.discountValue : null,
    };
  }) };
}
