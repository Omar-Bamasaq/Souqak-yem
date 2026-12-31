import { asRecord } from './contracts.ts';
import { isPublicId } from './marketplace.ts';

export function decodeNotification(value: unknown) {
  const record = asRecord(value);
  const data = asRecord(record?.data);
  if (!isPublicId(record?._id) || typeof record.title !== 'string' ||
      typeof record.body !== 'string' || typeof record.isRead !== 'boolean') throw new Error('Invalid notification');
  return {
    id: record._id, title: record.title, body: record.body, read: record.isRead,
    type: typeof record.type === 'string' ? record.type : null,
    conversationId: isPublicId(data?.conversationId) ? data.conversationId : null,
    adId: isPublicId(data?.adId) ? data.adId : null,
    orderId: isPublicId(data?.orderId) ? data.orderId : null,
    digitalOrderId: isPublicId(data?.walletServiceOrderId) ? data.walletServiceOrderId : null,
    storeType: data?.storeType === 'family-production' ? 'family-production' : 'store',
    created: typeof record.createdAt === 'string' && Number.isFinite(Date.parse(record.createdAt))
      ? record.createdAt : null,
  };
}

export function decodeNotificationPage(value: unknown) {
  const { page, pages, items } = asRecord(value) ?? {};
  if (typeof page !== 'number' || !Number.isSafeInteger(page) || page < 1 ||
      typeof pages !== 'number' || !Number.isSafeInteger(pages) || pages < 0 || !Array.isArray(items)) {
    throw new Error('Invalid notification pagination');
  }
  return { page, pages, items: items.map(decodeNotification) };
}

export function decodeUnreadCount(value: unknown) {
  const count = asRecord(value)?.count;
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) throw new Error('Invalid unread count');
  return count;
}
