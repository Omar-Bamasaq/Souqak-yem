import { asRecord } from './contracts.ts';
import { decodeOwnAd, isPublicId, type DirectoryType } from './marketplace.ts';

export type OwnerQuickEdit = {
  ownerStoreType: DirectoryType; expectedProductUpdate: string;
  price?: number; isAvailable?: boolean; inventoryEnabled?: true; stockQuantity?: number;
  discountEnabled?: boolean; discountType?: 'fixed' | 'percentage'; discountValue?: number;
};
export const storeSocialNames = { facebook: 'فيسبوك', instagram: 'إنستغرام', tiktok: 'تيك توك', youtube: 'يوتيوب', whatsappChannel: 'قناة أو مجموعة واتساب' } as const;
export type StoreContact = { type: 'mobile' | 'phone' | 'whatsapp'; value: string };
export type StoreBank = { _id?: string; bankName: string; accountHolderName: string; accountNumber: string; currency: 'YER' | 'SAR' | 'USD' };
export type StoreSettings = {
  description: string; location: string; phone: string; email: string; notificationEmail: string; deliveryAvailable: boolean;
  governorateId: string; cityId: string; customCityName: string; lat: string; lng: string; logo: string; cover: string;
  phones: StoreContact[]; whatsapp: StoreContact[]; social: Record<keyof typeof storeSocialNames, string>;
  activityKey: string; primaryColor: string; selectedCategories: string[]; bankAccounts: StoreBank[];
};
export function decodeStoreSettings(value: unknown): StoreSettings {
  const store = asRecord(value);
  if (!isPublicId(store?._id)) throw new Error('Invalid store settings');
  const text = (key: string) => typeof store[key] === 'string' ? store[key] : '';
  const id = (value: unknown) => isPublicId(value) ? value : isPublicId(asRecord(value)?._id) ? String(asRecord(value)?._id) : '';
  const coordinate = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
  const contacts = (value: unknown, whatsapp: boolean): StoreContact[] => Array.isArray(value) ? value.flatMap((entry) => {
    const row = asRecord(entry);
    return typeof row?.value === 'string' ? [{ value: row.value, type: whatsapp ? 'whatsapp' : row.type === 'phone' ? 'phone' : 'mobile' }] : [];
  }) : [];
  const phones = contacts(store.phones, false);
  const social = asRecord(store.social);
  return { description: text('description'), location: text('location'), phone: text('phone'), email: text('email'),
    notificationEmail: text('notificationEmail'), deliveryAvailable: store.deliveryAvailable === true,
    governorateId: id(store.governorateId), cityId: id(store.cityId), customCityName: text('customCityName'), lat: coordinate(store.lat), lng: coordinate(store.lng), logo: text('logo'), cover: text('cover'),
    phones: phones.length ? phones : text('phone') ? [{ type: 'mobile', value: text('phone') }] : [], whatsapp: contacts(store.whatsapp, true),
    activityKey: text('activityKey'), primaryColor: text('primaryColor'),
    selectedCategories: Array.isArray(store.selectedCategories) ? store.selectedCategories.map(id).filter(Boolean) : [],
    bankAccounts: Array.isArray(store.bankAccounts) ? store.bankAccounts.flatMap((raw): StoreBank[] => {
      const item = asRecord(raw);
      if (!item || (item.currency !== 'YER' && item.currency !== 'SAR' && item.currency !== 'USD') || typeof item.bankName !== 'string' ||
          typeof item.accountHolderName !== 'string' || typeof item.accountNumber !== 'string') return [];
      return [{ ...(isPublicId(item._id) ? { _id: item._id } : {}), bankName: item.bankName, accountHolderName: item.accountHolderName, accountNumber: item.accountNumber, currency: item.currency }];
    }) : [],
    social: { facebook: typeof social?.facebook === 'string' ? social.facebook : '', instagram: typeof social?.instagram === 'string' ? social.instagram : '',
      tiktok: typeof social?.tiktok === 'string' ? social.tiktok : '', youtube: typeof social?.youtube === 'string' ? social.youtube : '',
      whatsappChannel: typeof social?.whatsappChannel === 'string' ? social.whatsappChannel : '' } };
}

const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;

export function decodeOwnerStore(value: unknown) {
  if (value === null) return null;
  const store = asRecord(value);
  if (typeof store?.storeName !== 'string' || typeof store.status !== 'string') throw new Error('Invalid store profile');
  const capabilities = asRecord(store.capabilities);
  const subscription = asRecord(store.subscription);
  const plan = asRecord(subscription?.plan);
  return { id: isPublicId(store._id) ? store._id : null,
    studio: store.advancedCustomizationEnabled === true,
    name: store.storeName, slug: typeof store.slug === 'string' ? store.slug : '', activityKey: typeof store.activityKey === 'string' ? store.activityKey : '',
    status: store.status, active: store.effectiveStatus === 'active',
    renewalPending: Boolean(store.pendingRenewal),
    rejection: typeof store.rejectedReason === 'string' ? store.rejectedReason : '',
    inventory: capabilities?.inventory === true, discounts: capabilities?.discounts === true, orders: capabilities?.orders === true,
    delivery: capabilities?.delivery === true, attributes: capabilities?.dynamicAttributes === true,
    capabilities: Object.fromEntries(['orders', 'inventory', 'discounts', 'analytics', 'pwa', 'customization', 'delivery', 'notifications', 'multipleContacts']
      .map((feature) => [feature, capabilities?.[feature] === true])),
    subscription: subscription ? { status: typeof store.subscriptionStatus === 'string' ? store.subscriptionStatus : '',
      name: typeof plan?.name === 'string' ? plan.name : '',
      start: typeof subscription.startDate === 'string' ? subscription.startDate : '',
      end: typeof subscription.endDate === 'string' ? subscription.endDate : '' } : null,
    categories: Array.isArray(store.selectedCategories) ? store.selectedCategories.flatMap((raw) => {
      const category = asRecord(raw);
      return isPublicId(category?._id) && typeof category.name === 'string' ? [{ id: category._id, name: category.name }] : [];
    }) : [] };
}

export function decodeRenewalPlans(value: unknown) {
  if (!Array.isArray(value)) throw new Error('Invalid renewal plans');
  return value.flatMap((raw) => {
    const plan = asRecord(raw);
    const original = Number(plan?.price);
    const final = Number(plan?.finalPrice ?? plan?.price);
    if (!isPublicId(plan?._id) || typeof plan.name !== 'string' || !Number.isFinite(original) || original <= 0 ||
        !Number.isFinite(final) || final < 0) return [];
    return [{ id: plan._id, name: plan.name, price: final, currency: typeof plan.currency === 'string' ? plan.currency : '',
      duration: count(plan.durationInDays) }];
  });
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
