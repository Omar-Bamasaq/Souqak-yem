import { resolveApiOrigin } from './config.ts';
import { asRecord, decodeCategories, decodeLiveness, decodeReadiness } from './contracts.ts';
import { ApiError, kindForStatus } from './errors.ts';
import { retryAfterMs } from './retry.ts';
import { decodeLocations, decodeSearchAttributes, decodeSuggestions, searchFilters } from './search.ts';
import { attachmentName, decodeConversation, decodeConversationId, decodeConversations, decodeMessage, decodeMessages } from './conversations.ts';
import { decodeNotification, decodeNotificationPage, decodeUnreadCount } from './notifications.ts';
import { decodeExchangeRates } from './exchange-rates.ts';
import { decodeOwnerOverview, decodeOwnerProducts, decodeOwnerStore, decodeRenewalPlans, decodeStoreSettings,
  type OwnerQuickEdit, type StoreSettings } from './store-owner.ts';
import { decodeStoreOrder, decodeStoreOrders, type OrderTransition } from './store-orders.ts';
import { decodeCartOrder, decodeStoreCart } from './store-cart.ts';
import { decodeStoreDesign, decodeStudioDraft, type StudioDraft } from './store-design.ts';
import { decodeAdministrativeCampaigns, decodeCampaignSession, type CampaignEvent, type CampaignPlacement } from './administrative-campaigns.ts';
import { decodeBookings, decodeBookingRatings } from './bookings.ts';
import { decodeCommissions, decodeQuotePage, decodeWallet, record, records } from './commerce.ts';
import { decodeFollowerCount, decodeListingComment, decodeListingComments, decodeSellerProfile, decodeSellerReviews } from './listing-social.ts';
import {
  decodeAd, decodeAdDetail, decodeAds, decodeAuctionDetail, decodeAuctions, decodeCampaigns, decodeListingEditor, decodeOwnAd,
  decodeSimilarAds, decodeStoreActivities, decodeStoreCatalog, decodeStoreDetail, decodeStoreDirectory, decodeTag, decodeTagAds, decodeVerified,
  isPublicId, isPublicSlug, isTagKey, type CampaignPosition, type DirectoryType, type DirectoryView,
} from './marketplace.ts';

type TransportResponse = Pick<Response, 'ok' | 'status' | 'headers' | 'json' | 'arrayBuffer'>;
type Transport = (url: string, options: RequestInit) => Promise<TransportResponse>;

async function readAttachmentImage(response: TransportResponse) {
  const type = response.headers.get('Content-Type')?.split(';', 1)[0].trim();
  const length = Number(response.headers.get('Content-Length'));
  const max = 5 * 1024 * 1024;
  if (!type || !['image/jpeg', 'image/png', 'image/webp'].includes(type) ||
      !Number.isSafeInteger(length) || length < 1 || length > max) throw new Error('Invalid attachment headers');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length || bytes.length > max) throw new Error('Invalid attachment size');
  const parts: string[] = [];
  const chunkSize = 12_288;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    parts.push(btoa(String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))));
  }
  return 'data:' + type + ';base64,' + parts.join('');
}

async function readReceiptPdf(response: TransportResponse) {
  const size = Number(response.headers.get('Content-Length'));
  const max = 5 * 1024 * 1024;
  if (response.headers.get('Content-Type')?.split(';', 1)[0].trim() !== 'application/pdf' ||
      !Number.isSafeInteger(size) || size < 5 || size > max) throw new Error('Invalid PDF headers');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length !== size || String.fromCharCode(...bytes.subarray(0, 5)) !== '%PDF-') throw new Error('Invalid PDF');
  const parts: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 12_288) parts.push(btoa(String.fromCharCode(...bytes.subarray(offset, offset + 12_288))));
  return parts.join('');
}

export function createApiClient({
  configuredOrigin, development, localPerformance = false, transport, timeout = 8000,
}: {
  configuredOrigin?: string;
  development: boolean;
  localPerformance?: boolean;
  transport: Transport;
  timeout?: number;
}) {
  const origin = resolveApiOrigin(configuredOrigin, development, localPerformance);
  let rateLimitedUntil = 0;

  async function read<T>(
    path: string,
    decode: (value: unknown) => T,
    signal?: AbortSignal,
    acceptUnready = false,
    request?: { body?: object; formData?: FormData; bearer?: string; readBody?: (response: TransportResponse) => Promise<unknown> },
  ): Promise<T> {
    if (signal?.aborted) throw new ApiError('cancelled');
    if (!origin) throw new ApiError('configuration');
    if (rateLimitedUntil > Date.now()) throw new ApiError('rateLimit', 429, rateLimitedUntil);

    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; cancel(); }, request?.formData ? 90_000 : timeout);
    try {
      const response = await transport(origin + path, {
        method: request?.body || request?.formData ? 'POST' : 'GET',
        credentials: 'omit',
        redirect: 'error',
        headers: {
          Accept: request?.readBody ? 'image/*' : 'application/json', 'Cache-Control': request ? 'no-store' : 'no-cache',
          ...(request?.body ? { 'Content-Type': 'application/json' } : {}),
          ...(request?.bearer ? { Authorization: `Bearer ${request.bearer}` } : {}),
        },
        body: request?.formData ?? (request?.body ? JSON.stringify(request.body) : undefined),
        signal: controller.signal,
      });
      if (!response.ok && !(acceptUnready && response.status === 503)) {
        const header = response.headers.get('Retry-After');
        const limited = response.status === 429;
        const body = limited || request ? await response.json().catch(() => undefined) : undefined;
        const wait = retryAfterMs(header, body) ?? (limited ? 5000 : undefined);
        const retryAt = wait === undefined ? undefined : Date.now() + wait;
        if (limited && retryAt !== undefined) rateLimitedUntil = Math.max(rateLimitedUntil, retryAt);
        const code = asRecord(body)?.code;
        const failure = new ApiError(kindForStatus(response.status), response.status, retryAt,
          typeof code === 'string' && /^[A-Z_]{1,48}$/.test(code) ? code : undefined);
        const detail = asRecord(body)?.error;
        if (path.startsWith('/api/auth/native/') && response.status < 500 &&
            typeof detail === 'string' && detail.length < 300) failure.message = detail;
        throw failure;
      }
      try {
        if (response.status === 204) return decode(undefined);
        const contentType = response.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase();
        if (!request?.readBody && contentType !== 'application/json') throw new Error('Expected JSON');
        const decoded = decode(request?.readBody ? await request.readBody(response) : await response.json());
        if (controller.signal.aborted) throw new Error('Aborted');
        return decoded;
      } catch {
        throw new ApiError('invalid', response.status);
      }
    } catch (error) {
      if (timedOut) throw new ApiError('timeout');
      if (signal?.aborted) throw new ApiError('cancelled');
      if (error instanceof ApiError) throw error;
      throw new ApiError('network');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
  }

  return {
    origin,
    ads: ({ page = 1, revision, category, search, featured, filters, smart }: {
      page?: number; revision?: string; category?: string; search?: string; featured?: boolean;
      filters?: Record<string, string>; smart?: boolean;
    } = {}, signal?: AbortSignal) => {
      const params = new URLSearchParams({ ...searchFilters(filters ?? {}), page: String(page), limit: '20', placementPriority: 'true' });
      if (revision) params.set('placementRevision', revision);
      if (isPublicId(category)) params.set('categoryId', category);
      if (featured) params.set('featuredOnly', 'true');
      if (search) params.set('q', smart ? search.slice(0, 50) : search.slice(0, 50).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      return read(`/api/ads${smart ? '/smart-search' : ''}?${params}`, decodeAds, signal)
        .then((page) => ({ ...page, receivedAt: Date.now() }));
    },
    ad: (id: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/ads/${id}`, decodeAdDetail, signal) : Promise.reject(new ApiError('missing')),
    similarAds: (id: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/ads/${id}/similar?limit=8`, decodeSimilarAds, signal) : Promise.reject(new ApiError('missing')),
    tag: (key: string, signal?: AbortSignal) => isTagKey(key)
      ? read(`/api/tags/${encodeURIComponent(key)}`, decodeTag, signal) : Promise.reject(new ApiError('missing')),
    tagAds: (key: string, page: number, signal?: AbortSignal) => isTagKey(key)
      ? read(`/api/tags/${encodeURIComponent(key)}/ads?page=${page}&limit=20`, decodeTagAds, signal)
      : Promise.reject(new ApiError('missing')),
    storeActivities: (type: DirectoryType, signal?: AbortSignal) =>
      read('/api/stores/activities?' + new URLSearchParams({ type }), decodeStoreActivities, signal),
    storeRegistrationOptions: async (type: DirectoryType, signal?: AbortSignal) => {
      const [activities, categories, plans] = await Promise.all([
        read(`/api/stores/activities?type=${type}`, records, signal), read('/api/categories', records, signal),
        read(`/api/plans?type=${type}`, records, signal),
      ]);
      return { activities, categories, plans };
    },
    storeSlugAvailable: (slug: string, type: DirectoryType, bearer: string, signal?: AbortSignal) =>
      read(`/api/auth/native/store-registration/slug/${encodeURIComponent(slug)}?storeType=${type}`, record, signal, false, { bearer }),
    storeRegistrationDrafts: (bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/store-registration/drafts', records, signal, false, { bearer }),
    saveStoreRegistrationDraft: (body: object, bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/store-registration/drafts', record, signal, false, { bearer, body }),
    registerStore: (formData: FormData, bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/store-registration', record, signal, false, { bearer, formData }),
    storeDirectory: ({ type, view, page, activity, governorate, city }: {
      type: DirectoryType; view: DirectoryView; page: number; activity: string; governorate: string; city: string;
    }, signal?: AbortSignal) => {
      const params = new URLSearchParams({ storeType: type, view, page: String(page), limit: '12' });
      if (isPublicSlug(activity)) params.set('activityKey', activity);
      if (isPublicId(governorate)) params.set('governorateId', governorate);
      if (isPublicId(city)) params.set('cityId', city);
      return read('/api/stores/directory?' + params, (data) => decodeStoreDirectory(data, view), signal);
    },
    trackAdContact: (id: string, type: 'phone' | 'whatsapp', bearer?: string, signal?: AbortSignal) =>
      isPublicId(id) ? read(`/api/auth/native/ads/${id}/${bearer ? 'contact-click' : 'guest-contact-click'}`, (value) => {
        if (asRecord(value)?.success !== true) throw new Error('Invalid contact event');
      }, signal, false, { bearer, body: { type } }) : Promise.reject(new ApiError('missing')),
    listingComments: (id: string, page: number, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/ads/${id}/comments?page=${page}&limit=10`, decodeListingComments, signal)
      : Promise.reject(new ApiError('missing')),
    postListingComment: (id: string, text: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/ads/${id}/comments`, decodeListingComment, signal, false, { bearer, body: { text } })
      : Promise.reject(new ApiError('missing')),
    sellerReviews: (id: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/reviews/seller/${id}`, decodeSellerReviews, signal) : Promise.reject(new ApiError('missing')),
    sellerProfile: (id: string, page: number, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/sellers/${id}?page=${page}&limit=12`, decodeSellerProfile, signal) : Promise.reject(new ApiError('missing')),
    sellerFollowers: (id: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/follows/count/${id}`, decodeFollowerCount, signal) : Promise.reject(new ApiError('missing')),
    exchangeRates: (signal?: AbortSignal) => read('/api/admin/settings/public', decodeExchangeRates, signal),
    brokerageEnabled: (signal?: AbortSignal) => read('/api/admin/settings/public', (value) => record(value).brokerageEnabled === true, signal),
    referralProgramEnabled: (signal?: AbortSignal) => read('/api/admin/settings/public', (value) => record(value).referralProgramEnabled === true, signal),
    administrativeCampaignSession: () => read('/api/auth/native/administrative-campaigns/session', decodeCampaignSession),
    nativePushConfig: (bearer: string, signal?: AbortSignal) => read('/api/auth/native/push/config', (value) => {
      const config = record(value);
      return { available: config.available === true, campaignConsent: config.campaignConsent === true };
    }, signal, false, { bearer }),
    nativeCampaignPushConsent: (enabled: boolean, bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/push/campaign-consent', (value) => record(value).enabled === enabled, signal, false, { bearer, body: { enabled } }),
    nativeCampaignPushClick: (jobId: string, bearer: string) =>
      read('/api/auth/native/push/campaign-click', (value) => record(value).recorded === true, undefined, false, { bearer, body: { jobId } }),
    registerNativePush: (token: string, platform: 'android' | 'ios', bearer: string, signal?: AbortSignal, appVersion?: string) =>
      read('/api/auth/native/push/register', (value) => record(value).enabled === true, signal, false, { bearer, body: { token, platform, appVersion } }),
    unregisterNativePush: (bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/push/unregister', (value) => record(value).enabled === false, signal, false, { bearer, body: {} }),
    administrativeCampaigns: (body: { placementKey: CampaignPlacement; os: 'android' | 'ios'; appVersion: string; sessionId: string; installationId?: string; pageViewId: string; categoryId?: string; cityId?: string; governorateId?: string }, bearer?: string, signal?: AbortSignal) =>
      read('/api/auth/native/administrative-campaigns/eligible', (value) => decodeAdministrativeCampaigns(value, body.placementKey), signal, false, { bearer, body: { ...body, platform: 'native' } }),
    administrativeCampaignEvent: (id: string, body: { eligibilityToken: string; eventId: string; eventType: CampaignEvent; sessionId: string; installationId?: string; categoryId?: string }, bearer?: string) =>
      read(`/api/auth/native/administrative-campaigns/${id}/events`, (value) => record(value).ok === true, undefined, false, { bearer, body }),
    brokerageRead: (path: string, bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/brokerage/' + path, (value) => Array.isArray(value) ? records(value) : record(value), signal, false, { bearer }),
    brokerageAction: (path: string, body: object, bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/brokerage/' + path, record, signal, false, { bearer, body }),
    supportFaqs: (bearer: string, signal?: AbortSignal) => read('/api/auth/native/support/faqs', records, signal, false, { bearer }),
    supportMessages: (bearer: string, signal?: AbortSignal) => read('/api/auth/native/support/messages', records, signal, false, { bearer }),
    sendSupportMessage: (formData: FormData, bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/support/messages', record, signal, false, { bearer, formData }),
    deleteSupportConversation: (bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/support/delete', record, signal, false, { bearer, body: {} }),
    supportAttachment: (filename: string, bearer: string, signal?: AbortSignal) =>
      read(`/api/auth/native/support/attachments/${encodeURIComponent(filename)}`, (value) => {
        if (typeof value !== 'string') throw new Error('Invalid attachment');
        return value;
      }, signal, false, { bearer, readBody: readAttachmentImage }),
    bookingTypes: (signal?: AbortSignal) => read('/api/bookings/types', (value) => {
      if (!Array.isArray(value)) throw new Error('Invalid booking types');
      return value.filter((item): item is string => typeof item === 'string' && item.length > 0);
    }, signal),
    bookings: (filters: Record<string, string>, signal?: AbortSignal) =>
      read('/api/bookings?' + new URLSearchParams(Object.entries(filters).filter(([, value]) => !!value)), decodeBookings, signal),
    ownBookings: (bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/bookings/mine', decodeBookings, signal, false, { bearer }),
    bookingRatings: (bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/bookings/my-ratings', decodeBookingRatings, signal, false, { bearer }),
    rateBooking: (id: string, stars: number, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/bookings/${id}/rating`, (data) => {
        if (asRecord(data)?.ok !== true) throw new Error('Invalid booking rating');
      }, signal, false, { bearer, body: { stars } }) : Promise.reject(new ApiError('missing')),
    submitBooking: (formData: FormData, bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/bookings', (data) => decodeBookings([asRecord(data)?.item])[0], signal, false, { bearer, formData }),
    wallet: (bearer: string, signal?: AbortSignal) => read('/api/auth/native/commerce/wallet', decodeWallet, signal, false, { bearer }),
    accountStatistics: (bearer: string, signal?: AbortSignal) => read('/api/auth/native/commerce/account-statistics', (value) => {
      const stats = record(value);
      const orders = record(stats.orders);
      return { wallet: record(stats.wallet), orders, ads: record(stats.ads), followers: stats.followers, currencyTotals: records(orders.currencyTotals) };
    }, signal, false, { bearer }),
    withdrawals: (bearer: string, signal?: AbortSignal) => read('/api/auth/native/commerce/wallet/withdrawals', records, signal, false, { bearer }),
    withdrawalAccounts: (bearer: string, signal?: AbortSignal) => read('/api/auth/native/commerce/wallet/bank-accounts', records, signal, false, { bearer }),
    createWithdrawalAccount: (body: Record<string, string>, bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/commerce/wallet/bank-accounts', record, signal, false, { bearer, body }),
    withdraw: (formData: FormData, bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/commerce/wallet/withdrawals', record, signal, false, { bearer, formData }),
    withdrawalResult: (idempotencyKey: string, bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/commerce/wallet/withdrawals/result', record, signal, false, { bearer, body: { idempotencyKey } }),
    secureOrders: (side: 'buyer' | 'seller', bearer: string, signal?: AbortSignal) =>
      read(`/api/auth/native/commerce/secure-orders/${side}`, records, signal, false, { bearer }),
    secureOrder: (id: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/commerce/secure-orders/${id}`, record, signal, false, { bearer }) : Promise.reject(new ApiError('missing')),
    createSecureOrder: (body: object, bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/commerce/secure-orders', record, signal, false, { bearer, body }),
    secureOrderConversation: (id: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/commerce/secure-orders/${id}/conversation`, decodeConversationId, signal, false, { bearer, body: {} }) : Promise.reject(new ApiError('missing')),
    secureReceipt: (id: string, filename: string, bearer: string, signal?: AbortSignal) => isPublicId(id) && attachmentName(filename) === filename
      ? read(`/api/auth/native/commerce/secure-orders/${id}/receipts/${encodeURIComponent(filename)}`, (value) => {
        if (typeof value !== 'string') throw new Error('Invalid secure receipt');
        return value;
      }, signal, false, { bearer, readBody: readAttachmentImage }) : Promise.reject(new ApiError('missing')),
    secureReceiptPdf: (id: string, filename: string, bearer: string, signal?: AbortSignal) => isPublicId(id) && /^[a-z\d][a-z\d._-]{0,190}\.pdf$/i.test(filename) && !filename.includes('..')
      ? read(`/api/auth/native/commerce/secure-orders/${id}/receipts/${encodeURIComponent(filename)}`, (value) => {
        if (typeof value !== 'string') throw new Error('Invalid PDF receipt');
        return value;
      }, signal, false, { bearer, readBody: readReceiptPdf }) : Promise.reject(new ApiError('missing')),
    actOnSecureOrder: (id: string, action: 'approve' | 'reject' | 'pay' | 'ship' | 'confirm-delivery' | 'dispute' | 'review',
      body: object | FormData, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/commerce/secure-orders/${id}/${action}`, record, signal, false,
        body instanceof FormData ? { bearer, formData: body } : { bearer, body }) : Promise.reject(new ApiError('missing')),
    digitalCategories: (signal?: AbortSignal) => read('/api/wallet-services/categories', records, signal),
    digitalCatalog: (signal?: AbortSignal) => read('/api/wallet-services', (value) => records(record(value).services), signal),
    digitalFeeBands: (signal?: AbortSignal) => read('/api/wallet-services', (value) => records(record(value).feeBands), signal),
    digitalReceipt: (id: string, filename: string, bearer: string, signal?: AbortSignal) => {
      const pdf = /^[a-z\d][a-z\d._-]{0,190}\.pdf$/i.test(filename) && !filename.includes('..');
      return isPublicId(id) && (pdf || attachmentName(filename) === filename)
        ? read(`/api/auth/native/commerce/digital-orders/${id}/receipts/${encodeURIComponent(filename)}`, (value) => {
          if (typeof value !== 'string') throw new Error('Invalid receipt');
          return { pdf, data: value };
        }, signal, false, { bearer, readBody: pdf ? readReceiptPdf : readAttachmentImage }) : Promise.reject(new ApiError('missing'));
    },
    digitalOrders: (bearer: string, signal?: AbortSignal) => read('/api/auth/native/commerce/digital-orders', records, signal, false, { bearer }),
    digitalDrafts: (bearer: string, signal?: AbortSignal) => read('/api/auth/native/commerce/digital-drafts', records, signal, false, { bearer }),
    resumeDigitalDraft: (id: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/commerce/digital-drafts/${id}`, record, signal, false, { bearer }) : Promise.reject(new ApiError('missing')),
    digitalServiceVersion: (id: string, version: number, signal?: AbortSignal) => isPublicId(id) && Number.isSafeInteger(version) && version > 0
      ? read(`/api/wallet-services/services/${id}/versions/${version}`, record, signal) : Promise.reject(new ApiError('missing')),
    saveDigitalDraft: (body: object, bearer: string, signal?: AbortSignal) => read('/api/auth/native/commerce/digital-drafts', record, signal, false, { bearer, body }),
    digitalBanks: (signal?: AbortSignal) => read('/api/bank-accounts', records, signal),
    promotionPlans: (signal?: AbortSignal) => read('/api/plans?type=featured', records, signal),
    subscriptions: (bearer: string, signal?: AbortSignal) => read('/api/auth/native/subscriptions', records, signal, false, { bearer }),
    sellerVerification: (bearer: string, signal?: AbortSignal) => read('/api/auth/native/seller-verification', records, signal, false, { bearer }),
    submitSellerVerification: (formData: FormData, bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/seller-verification', record, signal, false, { bearer, formData }),
    welcomePromotion: (bearer: string, signal?: AbortSignal) => read('/api/auth/native/commerce/promotions/welcome', record, signal, false, { bearer }),
    activateWelcomePromotion: (adId: string, bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/commerce/promotions/welcome', record, signal, false, { bearer, body: { adId } }),
    ownAuctions: (page: number, bearer: string, signal?: AbortSignal) =>
      read(`/api/auth/native/auctions/mine?page=${page}`, (value) => {
        const result = record(value);
        return { items: records(result.items), totalPages: asRecord(result.pagination)?.totalPages };
      }, signal, false, { bearer }),
    auctionCategories: (signal?: AbortSignal) => read('/api/auctions/categories', (value) => records(record(value).items), signal),
    auctionSubmission: (signal?: AbortSignal) => read('/api/auctions/submission-requirements', record, signal),
    auctionCategoryRequirements: (id: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auctions/category-requirements?categoryId=${id}`, (value) => record(record(value).requirements), signal)
      : Promise.reject(new ApiError('missing')),
    ownAuction: (id: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/auctions/mine/${id}`, (value) => record(record(value).auction), signal, false, { bearer }) : Promise.reject(new ApiError('missing')),
    saveAuction: (id: string, formData: FormData, bearer: string, signal?: AbortSignal) => !id || isPublicId(id)
      ? read(`/api/auth/native/auctions${id ? `/${id}/edit` : ''}`, (value) => record(record(value).auction), signal, false, { bearer, formData })
      : Promise.reject(new ApiError('missing')),
    uploadAuctionDocument: (id: string, formData: FormData, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/auctions/${id}/documents`, (value) => record(record(value).auction), signal, false, { bearer, formData })
      : Promise.reject(new ApiError('missing')),
    submitAuction: (id: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/auctions/${id}/submit`, (value) => record(record(value).auction), signal, false, { bearer, body: { accepted: true } })
      : Promise.reject(new ApiError('missing')),
    actOnAuction: (id: string, action: 'cancel' | 'confirm' | 'report', reason: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/auctions/${id}/${action === 'cancel' ? 'cancel' : 'completion'}`, (value) => record(record(value).auction),
        signal, false, { bearer, body: action === 'cancel' ? { reason } : { action, reason } }) : Promise.reject(new ApiError('missing')),
    promotionRequests: (bearer: string, signal?: AbortSignal) => read('/api/auth/native/commerce/promotions', records, signal, false, { bearer }),
    promotionDrafts: (bearer: string, signal?: AbortSignal) => read('/api/auth/native/commerce/promotion-drafts', records, signal, false, { bearer }),
    savePromotionDraft: (body: { id?: string; adId: string; planId: string }, bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/commerce/promotion-drafts', record, signal, false, { bearer, body }),
    discardPromotionDraft: (id: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/commerce/promotion-drafts/${id}/discard`, () => undefined, signal, false, { bearer, body: {} })
      : Promise.reject(new ApiError('missing')),
    submitPromotion: (formData: FormData, bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/commerce/promotions', record, signal, false, { bearer, formData }),
    createDigitalOrder: (body: object, bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/commerce/digital-orders', record, signal, false, { bearer, body }),
    acceptDigitalQuote: (id: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/commerce/digital-orders/${id}/accept-quote`, record, signal, false, { bearer, body: {} })
      : Promise.reject(new ApiError('missing')),
    digitalPayment: (id: string, formData: FormData, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/commerce/digital-orders/${id}/payment`, record, signal, false, { bearer, formData })
      : Promise.reject(new ApiError('missing')),
    walletHistory: (bearer: string, signal?: AbortSignal) => read('/api/auth/native/commerce/wallet/transactions', records, signal, false, { bearer }),
    referralSummary: (bearer: string, signal?: AbortSignal) => read('/api/auth/native/commerce/referrals', record, signal, false, { bearer }),
    referralRelationships: (bearer: string, signal?: AbortSignal) => read('/api/auth/native/commerce/referrals/relationships', records, signal, false, { bearer }),
    platformReviews: (signal?: AbortSignal) => read('/api/platform-reviews/public', records, signal),
    submitPlatformReview: (body: { rating: number; comment: string; category: string; isAnonymous: boolean }, bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/platform-reviews', record, signal, false, { bearer, body }),
    referralCommissions: (page: number, bearer: string, signal?: AbortSignal) =>
      read(`/api/auth/native/commerce/referrals/commissions?page=${page}`, decodeCommissions, signal, false, { bearer }),
    quotes: (filters: Record<string, string>, signal?: AbortSignal) =>
      read('/api/quote-requests?' + new URLSearchParams(Object.entries(filters).filter(([, value]) => !!value)), decodeQuotePage, signal),
    quote: (id: string, signal?: AbortSignal, bearer?: string) => isPublicId(id)
      ? read(bearer ? `/api/auth/native/commerce/quotes/${id}` : `/api/quote-requests/${id}`, record, signal, false, bearer ? { bearer } : undefined)
      : Promise.reject(new ApiError('missing')),
    submitQuoteOffer: (id: string, body: Record<string, string>, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/commerce/quotes/${id}/offer`, record, signal, false, { bearer, body })
      : Promise.reject(new ApiError('missing')),
    ownQuotes: (offers: boolean, bearer: string, signal?: AbortSignal) =>
      read(`/api/auth/native/commerce/quotes/${offers ? 'offers/mine' : 'mine'}`, records, signal, false, { bearer }),
    createQuote: (formData: FormData, bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/commerce/quotes', record, signal, false, { bearer, formData }),
    quoteAction: (id: string, action: { reason: string } | { status: 'closed' | 'cancelled' } | { offerId: string }, bearer: string, signal?: AbortSignal) => {
      if (!isPublicId(id) || ('offerId' in action && !isPublicId(action.offerId))) return Promise.reject(new ApiError('missing'));
      const suffix = 'offerId' in action ? `select-offer/${action.offerId}` : 'reason' in action ? 'report' : 'status';
      return read(`/api/auth/native/commerce/quotes/${id}/${suffix}`, record, signal, false, { bearer, body: action });
    },
    sellerFollow: (id: string, bearer: string, toggle = false, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/sellers/${id}/follow`, (value) => {
        const following = asRecord(value)?.following;
        if (typeof following !== 'boolean') throw new Error('Invalid follow state');
        return following;
      }, signal, false, { bearer, body: toggle ? {} : undefined }) : Promise.reject(new ApiError('missing')),
    verifiedStores: (cursor?: string, signal?: AbortSignal) =>
      read(`/api/stores/discovery/verified${isPublicId(cursor) ? `?cursor=${cursor}` : ''}`, decodeVerified, signal),
    store: (slug: string, signal?: AbortSignal) => isPublicSlug(slug)
      ? read(`/api/stores/${encodeURIComponent(slug)}?limit=20`, decodeStoreDetail, signal)
      : Promise.reject(new ApiError('missing')),
    storeCatalog: (slug: string, { page, category, query, discounts }: {
      page: number; category?: string; query?: string; discounts?: boolean;
    }, signal?: AbortSignal) => {
      if (!isPublicSlug(slug)) return Promise.reject(new ApiError('missing'));
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (isPublicId(category)) params.set('categoryId', category);
      if (query?.trim()) params.set('q', query.trim().slice(0, 100));
      if (discounts) params.set('view', 'discounts');
      return read(`/api/stores/${encodeURIComponent(slug)}/catalog?${params}`, decodeStoreCatalog, signal);
    },
    auctions: (signal?: AbortSignal) =>
      read('/api/auctions?status=live&sort=endingSoon&page=1&pageSize=50', decodeAuctions, signal),
    auction: (id: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auctions/${id}`, decodeAuctionDetail, signal) : Promise.reject(new ApiError('missing')),
    placeAuctionBid: (id: string, amount: string, idempotencyKey: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/auctions/${id}/bids`, (value) => {
        if (!asRecord(value)) throw new Error('Invalid bid acknowledgement');
      }, signal, false, { bearer, body: { amount, idempotencyKey } }) : Promise.reject(new ApiError('missing')),
    campaigns: (position: CampaignPosition, signal?: AbortSignal) =>
      read(`/api/purchase-requests/campaigns?position=${position}`, decodeCampaigns, signal),
    categories: (signal?: AbortSignal) => read('/api/categories/main', decodeCategories, signal),
    categoryChildren: (id: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/categories/${id}/children`, decodeCategories, signal) : Promise.reject(new ApiError('missing')),
    categoryAttributes: (id: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/category-attributes/category/${id}`, decodeSearchAttributes, signal) : Promise.reject(new ApiError('missing')),
    searchSuggestions: (search: string, signal?: AbortSignal) => {
      const literal = search.trim().slice(0, 50).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return read(`/api/ads/search-suggestions?${new URLSearchParams({ q: literal, limit: '5' })}`, decodeSuggestions, signal);
    },
    governorates: (signal?: AbortSignal) => read('/api/governorates?active=true', decodeLocations, signal),
    cities: (id: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/cities?governorateId=${id}&active=true`, decodeLocations, signal) : Promise.reject(new ApiError('missing')),
    platformRating: (signal?: AbortSignal) => read('/api/platform-reviews/stats', (value) => {
      const { avgRating, totalCount } = asRecord(value) ?? {};
      if (typeof avgRating !== 'number' || !(avgRating >= 0 && avgRating <= 5) ||
          typeof totalCount !== 'number' || !Number.isSafeInteger(totalCount) || totalCount < 0) {
        throw new Error('Invalid platform rating');
      }
      return { average: avgRating, count: totalCount };
    }, signal),
    liveness: (signal?: AbortSignal) => read('/api/health/liveness', decodeLiveness, signal),
    readiness: (signal?: AbortSignal) => read('/api/health/readiness', decodeReadiness, signal, true),
    nativeLogin: (body: { mode: 'email' | 'identifier'; identifier: string; password: string }, signal?: AbortSignal) =>
      read('/api/auth/native/login', decodeTokens, signal, false, { body }),
    nativeRefresh: (refreshToken: string, signal?: AbortSignal) =>
      read('/api/auth/native/refresh', decodeTokens, signal, false, { body: { refreshToken } }),
    nativeMe: (bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/me', decodeUser, signal, false, { bearer }),
    favorites: (bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/favorites', (value) => {
        if (!Array.isArray(value)) throw new Error('Expected favorites');
        return value.map(decodeAd);
      }, signal, false, { bearer }),
    favorite: (id: string, bearer: string, signal?: AbortSignal, toggle = false) => isPublicId(id)
      ? read(`/api/auth/native/favorites/${id}`, (value) => {
        const { favorited } = asRecord(value) ?? {};
        if (typeof favorited !== 'boolean') throw new Error('Invalid favorite state');
        return favorited;
      }, signal, false, { bearer, body: toggle ? {} : undefined }) : Promise.reject(new ApiError('missing')),
    reportAd: (id: string, body: { category: string; reason: string; details?: string }, bearer: string, signal?: AbortSignal) =>
      isPublicId(id) ? read(`/api/auth/native/ads/${id}/report`, (value) => {
        if (!isPublicId(asRecord(value)?._id)) throw new Error('Invalid report response');
      }, signal, false, { bearer, body }) : Promise.reject(new ApiError('missing')),
    reportSeller: (id: string, body: { category: string; reason: string; details?: string }, bearer: string, signal?: AbortSignal) =>
      isPublicId(id) ? read(`/api/auth/native/sellers/${id}/report`, (value) => {
        if (!isPublicId(asRecord(value)?._id)) throw new Error('Invalid seller report');
      }, signal, false, { bearer, body }) : Promise.reject(new ApiError('missing')),
    conversations: (bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/conversations', decodeConversations, signal, false, { bearer }),
    adminInbox: (bearer: string, signal?: AbortSignal) => read('/api/auth/native/admin-inbox', (value) => {
      if (!Array.isArray(value)) throw new Error('Invalid admin inbox');
      return value.flatMap((raw) => {
        const item = asRecord(raw);
        return isPublicId(item?._id) && typeof item.title === 'string' && typeof item.content === 'string'
          ? [{ id: item._id, title: item.title, content: item.content, read: item.isRead === true, pinned: item.isPinned === true }] : [];
      });
    }, signal, false, { bearer }),
    readAdminMessage: (id: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/admin-inbox/${id}/read`, (value) => {
        if (asRecord(value)?.ok !== true) throw new Error('Invalid inbox acknowledgement');
      }, signal, false, { bearer, body: {} }) : Promise.reject(new ApiError('missing')),
    conversation: (id: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/conversations/${id}`, decodeConversation, signal, false, { bearer })
      : Promise.reject(new ApiError('missing')),
    closeConversationSale: (id: string, finalPrice: number, finalCurrency: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/conversations/${id}/close`, (value) => {
        if (asRecord(value)?.ok !== true) throw new Error('Invalid sale acknowledgement');
      }, signal, false, { bearer, body: { finalPrice, finalCurrency } }) : Promise.reject(new ApiError('missing')),
    conversationAction: (id: string, operation: 'mute' | 'unmute' | 'pin' | 'unpin' | 'hide',
      bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/conversations/${id}/${operation}`, (value) => {
        if (!asRecord(value)) throw new Error('Invalid conversation action');
      }, signal, false, { bearer, body: {} }) : Promise.reject(new ApiError('missing')),
    hideConversationMessage: (id: string, messageId: string, bearer: string, signal?: AbortSignal) =>
      isPublicId(id) && isPublicId(messageId)
        ? read(`/api/auth/native/conversations/${id}/messages/${messageId}/hide`, (value) => {
          if (asRecord(value)?.ok !== true) throw new Error('Invalid message action');
        }, signal, false, { bearer, body: {} }) : Promise.reject(new ApiError('missing')),
    blockedProfiles: (bearer: string, signal?: AbortSignal) => read('/api/auth/native/blocks', (value) => {
      if (!Array.isArray(value)) throw new Error('Expected blocked users');
      return value.flatMap((item) => {
        const blocked = asRecord(item)?.blockedId;
        const id = asRecord(blocked)?._id ?? blocked;
        const name = asRecord(blocked)?.name;
        return isPublicId(id) ? [{ id, name: typeof name === 'string' ? name : '' }] : [];
      });
    }, signal, false, { bearer }),
    setBlocked: (id: string, blocked: boolean, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/blocks/${id}/${blocked ? 'add' : 'remove'}`, (value) => {
        if (asRecord(value)?.blocked !== blocked) throw new Error('Invalid block state');
      }, signal, false, { bearer, body: {} }) : Promise.reject(new ApiError('missing')),
    openConversation: (adId: string, bearer: string, signal?: AbortSignal) => isPublicId(adId)
      ? read('/api/auth/native/conversations/open', decodeConversationId, signal, false, { bearer, body: { adId } })
      : Promise.reject(new ApiError('missing')),
    messages: (id: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/conversations/${id}/messages`, decodeMessages, signal, false, { bearer })
      : Promise.reject(new ApiError('missing')),
    sendMessage: (id: string, text: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/conversations/${id}/messages`, decodeMessage, signal, false, { bearer, body: { text } })
      : Promise.reject(new ApiError('missing')),
    sendMessageImages: (id: string, formData: FormData, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/conversations/${id}/messages`, decodeMessage, signal, false, { bearer, formData })
      : Promise.reject(new ApiError('missing')),
    conversationImage: (id: string, filename: string, bearer: string, signal?: AbortSignal) => isPublicId(id) && attachmentName(filename) === filename
      ? read(`/api/auth/native/conversations/${id}/attachments/${encodeURIComponent(filename)}`,
        (data) => {
          if (typeof data !== 'string') throw new Error('Invalid attachment');
          return data;
        }, signal, false, { bearer, readBody: readAttachmentImage })
      : Promise.reject(new ApiError('missing')),
    markConversationRead: (id: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/conversations/${id}/read`, (value) => {
        if (asRecord(value)?.ok !== true) throw new Error('Invalid acknowledgement');
      }, signal, false, { bearer, body: {} }) : Promise.reject(new ApiError('missing')),
    notifications: (page: number, bearer: string, signal?: AbortSignal) =>
      read(`/api/auth/native/notifications?page=${page}`, decodeNotificationPage, signal, false, { bearer }),
    notificationUnreadCount: (bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/notifications/unread-count', decodeUnreadCount, signal, false, { bearer }),
    notificationAction: (operation: 'read' | 'delete' | 'clear' | 'read-all', id: string | null, bearer: string, signal?: AbortSignal) => {
      const individual = operation === 'read' || operation === 'delete';
      if (individual && !isPublicId(id)) return Promise.reject(new ApiError('missing'));
      return read(`/api/auth/native/notifications/${individual ? id + '/' : ''}${operation}`, (value) => {
        if (operation === 'read') { decodeNotification(value); return; }
        if (asRecord(value)?.ok !== true) throw new Error('Invalid acknowledgement');
      }, signal, false, { bearer, body: {} });
    },
    ownAds: (status: '' | 'pending' | 'approved' | 'rejected' | 'sold', bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/listings' + (status ? '?status=' + status : ''), (value) => {
        if (!Array.isArray(value)) throw new Error('Expected own listings');
        return value.map(decodeOwnAd);
      }, signal, false, { bearer }),
    createListing: (formData: FormData, bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/listings', decodeOwnAd, signal, false, { bearer, formData }),
    listingEditor: (id: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/listings/${id}`, decodeListingEditor, signal, false, { bearer })
      : Promise.reject(new ApiError('missing')),
    updateListing: (id: string, formData: FormData, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/listings/${id}/edit`, decodeOwnAd, signal, false, { bearer, formData })
      : Promise.reject(new ApiError('missing')),
    removeListingImage: (id: string, filename: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/listings/${id}/images/remove`, decodeOwnAd, signal, false, { bearer, body: { filename } })
      : Promise.reject(new ApiError('missing')),
    storeProductEditor: (type: DirectoryType, id: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/store-owner/products/${id}?storeType=${type}`, decodeListingEditor, signal, false, { bearer })
      : Promise.reject(new ApiError('missing')),
    updateStoreProduct: (type: DirectoryType, id: string, formData: FormData, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/store-owner/products/${id}/edit?storeType=${type}`, decodeListingEditor, signal, false, { bearer, formData })
      : Promise.reject(new ApiError('missing')),
    removeStoreProductImage: (type: DirectoryType, id: string, filename: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/store-owner/products/${id}/images/remove?storeType=${type}`, decodeListingEditor, signal, false, { bearer, body: { filename } })
      : Promise.reject(new ApiError('missing')),
    ownAdSaleBuyers: (id: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/listings/${id}/sale-buyers`, (value) => {
        if (!Array.isArray(value)) throw new Error('Invalid buyers');
        return value.flatMap((item) => {
          const buyer = asRecord(item);
          if (!isPublicId(buyer?.id) || typeof buyer?.name !== 'string') return [];
          const contact = typeof buyer.contact === 'string' ? buyer.contact : '';
          return [{ id: buyer.id, name: contact ? `${buyer.name} · ${contact}` : buyer.name }];
        });
      }, signal, false, { bearer }) : Promise.reject(new ApiError('missing')),
    ownAdAction: (id: string, action: 'archive' | 'republish' | 'delete' | 'sold', bearer: string, signal?: AbortSignal, buyerId?: string) => isPublicId(id)
      ? read(`/api/auth/native/listings/${id}/${action}`, (value) => {
        if (action !== 'delete') { decodeOwnAd(value); return; }
        if (asRecord(value)?.ok !== true) throw new Error('Invalid deletion response');
      }, signal, false, { bearer, body: action === 'sold' && buyerId ? { buyerId } : {} }) : Promise.reject(new ApiError('missing')),
    nativeLogout: (refreshToken: string) =>
      read('/api/auth/native/logout', (value) => {
        if (value !== undefined) throw new Error('Expected no content');
      }, undefined, false, { body: { refreshToken } }),
    nativeStore: (type: 'store' | 'family-production', bearer: string, signal?: AbortSignal) =>
      read(`/api/stores/me?storeType=${type}&view=summary`, decodeStore, signal, false, { bearer }),
    ownerStoreProfile: (type: DirectoryType, bearer: string, signal?: AbortSignal) =>
      read(`/api/stores/me?storeType=${type}&view=summary`, decodeOwnerStore, signal, false, { bearer }),
    ownerStoreSettings: (type: DirectoryType, bearer: string, signal?: AbortSignal) =>
      read(`/api/auth/native/store-owner/settings?storeType=${type}`, decodeStoreSettings, signal, false, { bearer }),
    updateOwnerStoreMedia: (type: DirectoryType, formData: FormData, bearer: string, signal?: AbortSignal) =>
      read(`/api/auth/native/store-owner/settings/media?storeType=${type}`, decodeStoreSettings, signal, false, { bearer, formData }),
    updateOwnerStoreSettings: (type: DirectoryType, changes: Partial<StoreSettings>, bearer: string, signal?: AbortSignal) =>
      read(`/api/auth/native/store-owner/settings?storeType=${type}`, decodeStoreSettings, signal, false, { bearer, body: changes }),
    storeRenewalPlans: (type: DirectoryType, signal?: AbortSignal) =>
      read(`/api/plans?type=${type}`, decodeRenewalPlans, signal),
    storeCart: (bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/store-cart', decodeStoreCart, signal, false, { bearer }),
    studioDraft: (id: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/store-studio/${id}/draft`, decodeStudioDraft, signal, false, { bearer })
      : Promise.reject(new ApiError('missing')),
    saveStudioDraft: (id: string, expectedRevision: number, design: StudioDraft, bearer: string, signal?: AbortSignal) =>
      isPublicId(id) ? read(`/api/auth/native/store-studio/${id}/draft`, decodeStudioDraft, signal, false,
        { bearer, body: { expectedRevision, design } }) : Promise.reject(new ApiError('missing')),
    publishStudioDraft: (id: string, expectedRevision: number, bearer: string, signal?: AbortSignal) =>
      isPublicId(id) ? read(`/api/auth/native/store-studio/${id}/publish`, (value) => {
        const revision = asRecord(value)?.draftRevision;
        if (typeof revision !== 'number' || revision !== expectedRevision + 1) throw new Error('Invalid release revision');
        return revision;
      }, signal, false, { bearer, body: { expectedRevision } }) : Promise.reject(new ApiError('missing')),
    restoreStudioRelease: (id: string, releaseId: string, expectedRevision: number, bearer: string, signal?: AbortSignal) =>
      isPublicId(id) ? read(`/api/auth/native/store-studio/${id}/restore`, () => undefined,
        signal, false, { bearer, body: { releaseId, expectedRevision } }) : Promise.reject(new ApiError('missing')),
    previewStudio: (id: string, design: StudioDraft, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/store-studio/${id}/preview`, (value) => {
        const data = asRecord(value);
        const view = decodeStoreDesign(data?.design);
        if (!view || !Array.isArray(data?.products)) throw new Error('Invalid studio preview');
        return { view, products: data.products.map(decodeAd), collections: asRecord(data.collections) ?? {} };
      }, signal, false, { bearer, body: { design } }) : Promise.reject(new ApiError('missing')),
    studioMedia: (id: string, cursor: string | null, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/studio-assets/${id}/media${isPublicId(cursor) ? '?before=' + cursor : ''}`, (value) => {
        const page = asRecord(value);
        if (!Array.isArray(page?.items)) throw new Error('Invalid studio media');
        return { next: isPublicId(page.next) ? page.next : null, items: page.items.flatMap((raw) => {
          const item = asRecord(raw);
          return isPublicId(item?.id) ? [{ id: item.id, name: typeof item.name === 'string' ? item.name : '' }] : [];
        }) };
      }, signal, false, { bearer }) : Promise.reject(new ApiError('missing')),
    uploadStudioMedia: (id: string, formData: FormData, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/studio-assets/${id}/media`, (value) => {
        const asset = asRecord(value)?.id;
        if (!isPublicId(asset)) throw new Error('Invalid studio upload');
        return asset;
      }, signal, false, { bearer, formData }) : Promise.reject(new ApiError('missing')),
    studioImage: (id: string, asset: string, variant: string, bearer: string, signal?: AbortSignal) =>
      isPublicId(id) && isPublicId(asset) && ['thumb', 'med', 'full'].includes(variant)
        ? read(`/api/auth/native/studio-assets/store-design-preview/${id}/${asset}/${variant}`, (value) => String(value),
          signal, false, { bearer, readBody: readAttachmentImage }) : Promise.reject(new ApiError('missing')),
    checkoutStoreCart: (id: string, formData: FormData, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/store-cart/checkout/${id}`, decodeCartOrder, signal, false, { bearer, formData })
      : Promise.reject(new ApiError('missing')),
    changeStoreCart: (id: string, operation: 'add' | 'quantity' | 'remove', quantity: number, bearer: string,
      signal?: AbortSignal) => isPublicId(id) ? read(
      operation === 'add' ? '/api/auth/native/store-cart/items' : `/api/auth/native/store-cart/items/${id}/${operation}`,
      (value) => { if (asRecord(value)?.ok !== true) throw new Error('Invalid cart acknowledgement'); },
      signal, false, { bearer, body: operation === 'add' ? { productId: id, quantity }
        : operation === 'quantity' ? { quantity } : {} }) : Promise.reject(new ApiError('missing')),
    requestStoreRenewal: (type: DirectoryType, formData: FormData, bearer: string, signal?: AbortSignal) =>
      read(`/api/auth/native/store-owner/renew?storeType=${type}`, (value) => {
        if (!isPublicId(asRecord(asRecord(value)?.request)?._id)) throw new Error('Invalid renewal acknowledgement');
      }, signal, false, { bearer, formData }),
    ownerStoreOverview: (type: DirectoryType, bearer: string, signal?: AbortSignal) =>
      read(`/api/auth/native/store-owner/overview?storeType=${type}`, decodeOwnerOverview, signal, false, { bearer }),
    ownerOrders: (type: DirectoryType, page: number, status: string, search: string, bearer: string, signal?: AbortSignal) => {
      const params = new URLSearchParams({ storeType: type, page: String(page), status, q: search });
      return read('/api/auth/native/store-owner/orders?' + params, decodeStoreOrders, signal, false, { bearer });
    },
    ownerOrder: (type: DirectoryType, id: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/store-owner/orders/${id}?storeType=${type}`, decodeStoreOrder, signal, false, { bearer })
      : Promise.reject(new ApiError('missing')),
    ownerOrderReceipt: (type: DirectoryType, id: string, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/store-owner/orders/${id}/receipt?storeType=${type}`, (data) => {
        if (typeof data !== 'string') throw new Error('Invalid receipt');
        return data;
      }, signal, false, { bearer, readBody: readAttachmentImage }) : Promise.reject(new ApiError('missing')),
    changeOwnerOrderStatus: (type: DirectoryType, id: string, status: OrderTransition, bearer: string, signal?: AbortSignal) =>
      isPublicId(id) ? read(`/api/auth/native/store-owner/orders/${id}/status?storeType=${type}`, decodeStoreOrder,
        signal, false, { bearer, body: { status } }) : Promise.reject(new ApiError('missing')),
    readOwnerOrderNotifications: (type: DirectoryType, bearer: string, signal?: AbortSignal) =>
      read(`/api/auth/native/store-owner/order-notifications/read?storeType=${type}`, (data) => {
        if (asRecord(data)?.ok !== true) throw new Error('Invalid notification acknowledgement');
      }, signal, false, { bearer, body: {} }),
    ownerStoreProducts: (type: DirectoryType, page: number, status: string, search: string, bearer: string, signal?: AbortSignal) => {
      const params = new URLSearchParams({ storeType: type, page: String(page), status, q: search });
      return read('/api/auth/native/store-owner/products?' + params, decodeOwnerProducts, signal, false, { bearer });
    },
    updateOwnerProduct: (id: string, body: OwnerQuickEdit, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/store-owner/products/${id}/quick-edit`, decodeOwnAd, signal, false, { bearer, body })
      : Promise.reject(new ApiError('missing')),
    archiveOwnerProduct: (id: string, ownerStoreType: DirectoryType, bearer: string, signal?: AbortSignal) => isPublicId(id)
      ? read(`/api/auth/native/store-owner/products/${id}/archive`, (value) => {
        if (!asRecord(value)) throw new Error('Invalid archive acknowledgement');
      }, signal, false, { bearer, body: { ownerStoreType } }) : Promise.reject(new ApiError('missing')),
    nativeAccountAction: (action: 'register' | 'personal-recovery' | 'email-recovery' | 'email-recovery/reset' |
      'required-password' | 'profile' | 'change-password' | 'delete-account' |
      'phone-verification/request' | 'phone-verification/verify', body: object, bearer?: string, signal?: AbortSignal) =>
      read(`/api/auth/native/${action}`, (value) => {
        if (!asRecord(value)) throw new Error('Invalid account response');
      }, signal, false, { body, bearer }),
    nativePhoneStatus: (bearer: string, signal?: AbortSignal) =>
      read('/api/auth/native/phone-verification', (value) => {
        const data = asRecord(value);
        if (!data || typeof data.phone !== 'string') throw new Error('Invalid phone status');
        const request = asRecord(data.request);
        return {
          verified: typeof data.phoneVerifiedAt === 'string',
          status: typeof request?.status === 'string' ? request.status : null,
          reason: typeof request?.rejectionReason === 'string' ? request.rejectionReason : null,
        };
      }, signal, false, { bearer }),
  };
}

export function decodeTokens(value: unknown) {
  const data = asRecord(value);
  if (typeof data?.accessToken !== 'string' || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(data.accessToken) ||
      typeof data.refreshToken !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(data.refreshToken)) throw new Error('Invalid tokens');
  return { accessToken: data.accessToken, refreshToken: data.refreshToken };
}

function decodeUser(value: unknown) {
  const user = asRecord(asRecord(value)?.user);
  if (typeof user?.id !== 'string' || !/^[a-f\d]{24}$/i.test(user.id) || typeof user.name !== 'string' ||
      (user.email !== null && typeof user.email !== 'string') ||
      (user.phone !== null && typeof user.phone !== 'string')) throw new Error('Invalid profile');
  return { id: user.id, name: user.name, email: user.email, phone: user.phone,
    canManageListingPublication: user.canManageListingPublication === true,
    phoneVerifiedAt: typeof user.phoneVerifiedAt === 'string' ? user.phoneVerifiedAt : null };
}

function decodeStore(value: unknown) {
  if (value === null) return false;
  const store = asRecord(value);
  if (typeof store?.status !== 'string' || typeof store.subscriptionStatus !== 'string') throw new Error('Invalid store');
  return store.status === 'active' && store.subscriptionStatus === 'active';
}
