import { decodeStoreDesign } from './store-design.ts';
import { asRecord } from './contracts.ts';

const identifier = /^[a-f\d]{24}$/i;
export function isPublicId(value: unknown): value is string {
  return typeof value === 'string' && identifier.test(value);
}
export function isPublicSlug(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 160 && /^[\p{L}\p{N}_-]+$/u.test(value);
}
export function isTagKey(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 160 && value.trim().length > 0 &&
    !/[\/\\\x00-\x1f\x7f]/.test(value) && !/^\.{1,2}$/.test(value);
}
const str = (value: unknown, max = 256) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const date = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? Date.parse(value) : null;
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
const pictures = (value: unknown) => Array.isArray(value) ? value.slice(0, 10).map((item) => str(item, 600)).filter(Boolean) : [];
const named = (value: unknown) => str(asRecord(value)?.name);
export const currencies = ['YER', 'YER_ADEN', 'YER_SANAA', 'SAR', 'USD'] as const;
export type Currency = typeof currencies[number];
const currency = (value: unknown) => currencies.find((item) => item === value) ?? null;
function list<T>(value: unknown, decode: (item: unknown) => T, maximum: number) {
  if (!Array.isArray(value) || value.length > maximum) throw new Error('Invalid marketplace list');
  return value.map(decode);
}

export function decodeAd(value: unknown) {
  const data = asRecord(value);
  const title = str(data?.title);
  if (!isPublicId(data?._id) || !title) throw new Error('Invalid ad');
  const price = number(data.price);
  const originalPrice = number(data.originalPrice);
  const unitPrice = number(data.unitPrice);
  const discount = data.discountEnabled === true && originalPrice !== null && unitPrice !== null && unitPrice < originalPrice;
  const user = asRecord(data.userId);
  const store = asRecord(data.storeProfileId);
  const storeName = str(store?.storeName);
  return {
    id: data._id, title, images: pictures(data.images), description: str(data.description, 12000),
    currency: currency(data.currency), price: discount ? unitPrice : price,
    originalPrice: discount ? originalPrice : null, onContact: data.priceOnContact === true,
    featured: data.featured === true, welcome: data.isWelcomePromoted === true,
    sellerVerified: user?.isVerifiedSeller === true && user.verificationStatus === 'verified',
    condition: str(data.condition), adType: data.adType === 'order' ? 'order' : 'sell',
    location: [named(data.governorateId), named(data.cityId)].filter(Boolean).join(' · '),
    sellerName: storeName || str(data.sellerName) || str(user?.name),
    sellerId: isPublicId(user?._id) ? user._id : isPublicId(data.userId) ? data.userId : null,
    sellerImage: str(storeName ? store?.logo : user?.avatar, 600),
    sellerStore: storeName ? (store?.storeType === 'family-production' ? 'أسرة منتجة' : 'متجر') : '',
    sellerStoreSlug: isPublicSlug(store?.slug) ? store.slug : null,
    contacts: number(data.contactsCount),
    available: typeof data.isAvailable === 'boolean' ? data.isAvailable : null,
    delivery: data.isAvailableForDelivery === true,
    stock: data.inventoryEnabled === true ? number(data.stockQuantity) : null,
    expiresAt: date(data.expiresAt),
    sponsoredUntil: date(data.placementSponsoredUntil),
  };
}
export type Ad = ReturnType<typeof decodeAd>;
export function decodeAdDetail(value: unknown) {
  const ad = decodeAd(value);
  const data = asRecord(value);
  const attributes = data?.attributes;
  const specifications = Array.isArray(attributes) ? attributes.flatMap((raw) => {
    const item = asRecord(raw);
    const attribute = asRecord(item?.attributeId);
    const label = str(attribute?.label) || str(attribute?.name);
    const field = item?.value;
    const values = Array.isArray(field) ? field : [field];
    const display = values.flatMap((entry) => {
      if (entry === true || entry === 'true') return ['نعم'];
      if (entry === false || entry === 'false') return ['لا'];
      if (typeof entry === 'number' && Number.isFinite(entry)) return [String(entry)];
      const text = str(entry, 1000).trim();
      return text ? [text] : [];
    }).join('، ');
    return label && display ? [{ label, value: display }] : [];
  }) : [];
  const store = asRecord(data?.storeProfileId);
  const personal = asRecord(data?.contactInfo);
  const category = asRecord(data?.categoryId);
  const parentCategory = asRecord(data?.parentCategory);
  const numbers = (input: unknown, whatsapp: boolean) => {
    const values = Array.isArray(input) ? input : [input];
    return [...new Set(values.flatMap((entry) => {
      const raw = str(asRecord(entry)?.value ?? entry, 64);
      if (!raw || !/^\+?[0-9 ()-]+$/.test(raw)) return [];
      const digits = raw.replace(/\D/g, '');
      const normalized = whatsapp ? digits.replace(/^00/, '') : (raw.startsWith('+') ? '+' : '') + digits;
      return /^\+?\d{7,15}$/.test(normalized) ? [normalized] : [];
    }))];
  };
  const phones = numbers(store?.phones, false);
  const email = str(store?.email);
  return { ...ad, specifications, publishedAt: date(data?.publishedAt) ?? date(data?.createdAt),
    tags: Array.isArray(data?.tagNames) ? [...new Set(data.tagNames.filter(isTagKey))] : [],
    categories: [parentCategory, category].flatMap((item) => {
      const name = str(item?.name);
      return isPublicId(item?._id) && name ? [{ id: item._id, name }] : [];
    }),
    featured: ad.featured || data?.isFeatured === true,
    status: str(data?.status, 40),
    sold: data?.sold === true || data?.status === 'sold' || data?.status === 'SOLD',
    detailSellerVerified: asRecord(data?.userId)?.isVerifiedSeller === true, storeProduct: !!store,
    detailStoreType: store ? (store.storeType === 'family-production' ? 'family-production' as const : 'store' as const) : null,
    sellerSince: date(asRecord(data?.userId)?.createdAt), views: number(data?.viewCount),
    negotiable: data?.negotiable === true, contact: store ? {
    phones: phones.length ? phones : numbers(store.phone, false),
    whatsapp: numbers(store.whatsapp, true),
    whatsappOrdering: store.whatsappOrderingEnabled === true,
    email: /^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(email) ? email : '',
  } : {
    phones: personal?.showPhone === true ? numbers(personal.phone, false) : [],
    whatsapp: personal?.showWhatsApp === true ? numbers(personal.whatsapp, true) : [],
    whatsappOrdering: false,
    email: '',
  } };
}
export const decodeSimilarAds = (value: unknown) => list(value, decodeAd, 8);
export function decodeTag(value: unknown) {
  const tag = asRecord(value);
  if (!isTagKey(tag?.slug) || !isTagKey(tag.name)) throw new Error('Invalid tag');
  return { slug: tag.slug, name: tag.name, description: str(tag.description, 1000) };
}
export function decodeTagAds(value: unknown) {
  const data = asRecord(value);
  const page = number(data?.page);
  const pages = number(data?.pages);
  if (page === null || page < 1 || !Number.isInteger(page) || pages === null || !Number.isInteger(pages)) {
    throw new Error('Invalid tag pagination');
  }
  return { page, pages, items: list(data?.items, decodeAd, 20) };
}
export function decodeOwnAd(value: unknown) {
  const data = asRecord(value);
  return { ...decodeAd(value), status: str(data?.status, 40), archived: data?.isArchived === true,
    sold: data?.sold === true || data?.status === 'sold', publishedAt: date(data?.publishedAt),
    views: number(data?.views) ?? number(data?.viewCount) };
}
export function decodeListingEditor(value: unknown) {
  const data = asRecord(value) ?? {};
  const ad = decodeOwnAd(value);
  const reference = (id: unknown) => {
    const key = asRecord(id)?._id ?? id;
    return isPublicId(key) ? key : '';
  };
  const contacts = asRecord(data.contactInfo);
  const coordinates = asRecord(data.location)?.coordinates;
  const coordinate = (index: number) => Array.isArray(coordinates) && typeof coordinates[index] === 'number' && Number.isFinite(coordinates[index]) ? String(coordinates[index]) : '';
  const attributes: Record<string, string> = {};
  if (Array.isArray(data.attributes)) {
    for (const entry of data.attributes) {
      const item = asRecord(entry);
      const id = reference(item?.attributeId);
      const value = item?.value;
      if (id && (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')) {
        attributes['attr_' + id] = String(value);
      }
    }
  }
  return { ...ad, updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '', form: {
    ...attributes, title: ad.title, description: ad.description, adType: ad.adType,
    price: typeof data.price === 'number' ? String(data.price) : '', currency: ad.currency ?? 'YER_ADEN',
    category: reference(data.categoryId), governorate: reference(data.governorateId), city: reference(data.cityId),
    condition: ad.condition, onContact: ad.onContact ? '1' : '', negotiable: data.negotiable === true ? '1' : '',
    available: data.isAvailable === false ? '' : '1', delivery: data.isAvailableForDelivery === true ? '1' : '',
    inventory: data.inventoryEnabled === true ? '1' : '',
    stock: number(data.stockQuantity)?.toString() ?? '', discount: data.discountEnabled === true ? '1' : '',
    discountType: data.discountType === 'fixed' ? 'fixed' : 'percentage', discountValue: number(data.discountValue)?.toString() ?? '',
    phone: contacts?.showPhone === true ? str(contacts.phone) : '',
    whatsapp: contacts?.showWhatsApp === true ? str(contacts.whatsapp) : '',
    tagNames: Array.isArray(data.tagNames) ? data.tagNames.filter((item): item is string => typeof item === 'string').join('، ') : '',
    lat: coordinate(1), lng: coordinate(0),
  } };
}
export function decodeAds(value: unknown) {
  const data = asRecord(value);
  const page = number(data?.page);
  const pages = number(data?.pages);
  const revision = data?.placementRevision;
  if (!page || !Number.isInteger(page) || pages === null || !Number.isInteger(pages) ||
      typeof revision !== 'string' || !/^[a-f\d]{64}$/i.test(revision)) throw new Error('Invalid ads pagination');
  return { page, pages, revision, receivedAt: 0, refreshInMs: number(data?.placementRefreshInMs),
    spellingSuggestion: str(data?.spellingSuggestion, 50), items: list(data?.items, decodeAd, 100) };
}
export type AdsPage = ReturnType<typeof decodeAds>;

function decodeStore(value: unknown) {
  const data = asRecord(value);
  const name = str(data?.storeName);
  if (!isPublicId(data?._id) || !isPublicSlug(data.slug) || !name) throw new Error('Invalid store');
  return { id: data._id, slug: data.slug, name, image: str(data.image || data.logo || data.cover, 600),
    description: str(data.description, 3000), activity: str(data.businessActivity) };
}
export type Store = ReturnType<typeof decodeStore>;
export type DirectoryType = 'store' | 'family-production';
export type DirectoryView = 'stores' | 'discounts';
export function decodeStoreActivities(value: unknown) {
  if (!Array.isArray(value)) throw new Error('Invalid activities');
  return value.flatMap((raw) => {
    const item = asRecord(raw);
    const id = str(item?.activityKey);
    const name = str(item?.nameAr);
    return isPublicSlug(id) && name ? [{ id, name }] : [];
  });
}

export function decodeStoreDirectory(value: unknown, view: DirectoryView) {
  const data = asRecord(value);
  const pagination = asRecord(data?.pagination);
  const page = number(pagination?.page);
  if (!page || !Number.isInteger(page) || typeof pagination?.hasNextPage !== 'boolean') {
    throw new Error('Invalid store directory pagination');
  }
  const items = view === 'discounts'
    ? list(data?.items, (item) => ({ kind: 'ad' as const, item: decodeAd(item) }), 24)
    : list(data?.items, (item) => ({ kind: 'store' as const, item: decodeStore(item),
      location: str(asRecord(item)?.location) }), 24);
  return { page, hasNextPage: pagination.hasNextPage, items };
}
export function decodeVerified(value: unknown) {
  const data = asRecord(value);
  const cursor = data?.nextCursor;
  if (cursor !== null && !isPublicId(cursor)) throw new Error('Invalid store cursor');
  return { items: list(data?.items, decodeStore, 12), nextCursor: cursor };
}
export function decodeStoreDetail(value: unknown) {
  const data = asRecord(value);
  const raw = asRecord(data?.store);
  const categories = Array.isArray(raw?.selectedCategories) ? raw.selectedCategories.flatMap((entry) => {
    const option = asRecord(entry);
    const name = str(option?.name);
    return isPublicId(option?._id) && name ? [{ id: option._id, name }] : [];
  }) : [];
  const contact = asRecord(raw?.contact);
  const phone = typeof contact?.phone === 'string' ? contact.phone.replace(/[\s()-]/g, '') : '';
  const design = (raw?.advancedCustomizationEnabled === true ? decodeStoreDesign(raw.publishedDesign) : null)
    ?? decodeStoreDesign(raw?.defaultDesign);
  const source = raw?.advancedCustomizationEnabled === true
    ? raw.designProducts ?? asRecord(raw.advancedCustomization)?.featuredProducts : undefined;
  const designProducts = Array.isArray(source) ? source.slice(0, 256).map(decodeAd) : [];
  const designCollections = asRecord(raw?.designCollections) ?? {};
  return { store: decodeStore(raw), ...decodeStoreCatalog(data), categories, design, designProducts, designCollections,
    cover: str(raw?.cover, 600), location: str(raw?.location),
    family: raw?.storeType === 'family-production', discounts: raw?.discountsEnabled === true, cartEnabled: raw?.cartEnabled === true,
    phone: /^\+?\d{6,17}$/.test(phone) ? phone : null };
}

export function decodeStoreCatalog(value: unknown) {
  const data = asRecord(value);
  const page = number(data?.page);
  const pages = number(data?.pages);
  if (!page || !Number.isSafeInteger(page) || pages === null || !Number.isSafeInteger(pages)) {
    throw new Error('Invalid store catalog pagination');
  }
  return { page, pages, total: number(data?.total) ?? 0, items: list(data?.products ?? data?.ads ?? [], decodeAd, 24) };
}

function decodeAuction(value: unknown) {
  const data = asRecord(value);
  const title = str(data?.title);
  const endAt = date(data?.endAt);
  const amount = typeof data?.currentPrice === 'string' && /^\d{1,18}(\.\d{1,8})?$/.test(data.currentPrice)
    ? data.currentPrice : number(data?.currentPrice);
  if (!isPublicId(data?.id) || !title || endAt === null || !['live', 'scheduled', 'ended'].includes(String(data.status))) {
    throw new Error('Invalid auction');
  }
  return { id: data.id, title, endAt, amount, currency: currency(data.currency), images: pictures(data.images),
    status: String(data.status), description: str(data.description, 12000),
    location: [named(data.governorate), named(data.city)].filter(Boolean).join(' · ') };
}
export type Auction = ReturnType<typeof decodeAuction>;
export function decodeAuctions(value: unknown) {
  return list(asRecord(value)?.items, decodeAuction, 50);
}
export function decodeAuctionDetail(value: unknown) {
  const data = asRecord(value);
  const raw = asRecord(data?.auction);
  const auction = decodeAuction(raw);
  const money = (value: unknown) => typeof value === 'string' && /^\d{1,18}(\.\d{1,8})?$/.test(value) ? value : number(value);
  return { ...auction, startsAt: date(raw?.startAt), starting: money(raw?.startingPrice), increment: money(raw?.minimumIncrement),
    minimumBid: money(raw?.minimumBidAmount), bidCount: number(raw?.bidCount),
    category: named(raw?.category), seller: named(raw?.seller), condition: str(raw?.itemCondition, 2000),
    defects: str(raw?.defectsNotes, 2000), delivery: str(raw?.deliveryDetails, 2000),
    winner: named({ name: asRecord(raw?.winner)?.label }),
    bids: Array.isArray(data?.bids) ? data.bids.slice(0, 50).flatMap((item) => {
      const bid = asRecord(item);
      const sequence = number(bid?.sequence);
      const amount = money(bid?.amount);
      return sequence !== null && amount !== null
        ? [{ sequence, amount, label: str(bid?.bidderLabel), at: date(bid?.createdAt) }] : [];
    }) : [] };
}

export function decodeCampaigns(value: unknown) {
  return list(value, (item) => {
    const data = asRecord(item);
    const product = asRecord(data?.product);
    const endsAt = date(data?.endsAt);
    const title = str(product?.title);
    if (!isPublicId(data?._id) || !isPublicId(product?._id) || !title || endsAt === null || data.serviceType !== 'placement') {
      throw new Error('Invalid campaign');
    }
    const seconds = number(data.rotationIntervalSeconds);
    return { id: data._id, adId: product._id, image: str(product.image, 600), title, endsAt,
      delay: (seconds && Number.isInteger(seconds) && seconds <= 60 ? seconds : 5) * 1000 };
  }, 10);
}
export type Campaign = ReturnType<typeof decodeCampaigns>;
export type CampaignPosition = 'home' | 'between_ads' | 'category';
