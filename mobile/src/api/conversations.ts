import { asRecord } from './contracts.ts';
import { isPublicId } from './marketplace.ts';

export function attachmentName(value: unknown) {
  if (typeof value !== 'string') return null;
  const name = value.replace(/^(?:private\/|\/?uploads\/)/, '');
  return /^[a-z\d][a-z\d._-]{0,190}\.(?:jpe?g|png|webp)$/i.test(name) && !name.includes('..') ? name : null;
}

export function decodeConversationId(value: unknown) {
  const id = asRecord(value)?._id;
  if (!isPublicId(id)) throw new Error('Invalid conversation id');
  return id;
}

export function decodeConversations(value: unknown) {
  if (!Array.isArray(value)) throw new Error('Expected conversations');
  return value.map(decodeConversation);
}

export function decodeConversation(item: unknown) {
    const data = asRecord(item) ?? {};
    const ad = asRecord(data.adId);
    return {
      id: decodeConversationId(item),
      counterpart: isPublicId(data.counterpartId) ? data.counterpartId : null,
      adId: isPublicId(ad?._id) ? ad._id : isPublicId(data.adId) ? data.adId : null,
      title: typeof data.counterpartName === 'string' ? data.counterpartName : '',
      listing: typeof ad?.title === 'string' ? ad.title : '',
      unread: typeof data.unreadCount === 'number' && Number.isSafeInteger(data.unreadCount) && data.unreadCount >= 0
        ? data.unreadCount : 0,
      preview: typeof data.lastMessage === 'string' ? data.lastMessage : '',
      updatedAt: typeof data.updatedAt === 'string' && Number.isFinite(Date.parse(data.updatedAt)) ? Date.parse(data.updatedAt) : null,
      pinned: data.isPinned === true,
      muted: data.muted === true,
      canCloseSale: data.canCloseSale === true,
      closed: data.isClosed === true,
      salePrice: typeof ad?.price === 'number' && Number.isFinite(ad.price) ? ad.price : 0,
      saleCurrency: typeof ad?.currency === 'string' ? ad.currency : 'YER_ADEN',
    };
}

export function decodeMessage(value: unknown) {
  const data = asRecord(value);
  const sender = asRecord(data?.senderId)?._id ?? data?.senderId;
  const timestamp = typeof data?.createdAt === 'string' ? Date.parse(data.createdAt) : NaN;
  if (!isPublicId(data?._id) || !Number.isFinite(timestamp)) throw new Error('Invalid message');
  return {
    id: data._id, sender: isPublicId(sender) ? sender : null,
    text: typeof data.text === 'string' ? data.text : '', at: timestamp,
    read: data.status === 'read', images: Array.isArray(data.images)
      ? data.images.slice(0, 5).flatMap((item) => { const name = attachmentName(item); return name ? [name] : []; })
      : [],
  };
}

export function decodeMessages(value: unknown) {
  if (!Array.isArray(value)) throw new Error('Expected messages');
  return value.map(decodeMessage);
}
