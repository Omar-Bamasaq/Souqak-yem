import { asRecord } from './contracts.ts';
import { isPublicId } from './marketplace.ts';

export function decodeConversationId(value: unknown) {
  const id = asRecord(value)?._id;
  if (!isPublicId(id)) throw new Error('Invalid conversation id');
  return id;
}

export function decodeConversations(value: unknown) {
  if (!Array.isArray(value)) throw new Error('Expected conversations');
  return value.map((item) => {
    const data = asRecord(item) ?? {};
    const ad = asRecord(data.adId);
    return {
      id: decodeConversationId(item),
      title: typeof data.counterpartName === 'string' ? data.counterpartName : '',
      listing: typeof ad?.title === 'string' ? ad.title : '',
      unread: typeof data.unreadCount === 'number' && Number.isSafeInteger(data.unreadCount) && data.unreadCount >= 0
        ? data.unreadCount : 0,
      preview: typeof data.lastMessage === 'string' ? data.lastMessage : '',
      pinned: data.isPinned === true,
      muted: data.muted === true,
    };
  });
}

export function decodeMessage(value: unknown) {
  const data = asRecord(value);
  const sender = asRecord(data?.senderId)?._id ?? data?.senderId;
  const timestamp = typeof data?.createdAt === 'string' ? Date.parse(data.createdAt) : NaN;
  if (!isPublicId(data?._id) || !Number.isFinite(timestamp)) throw new Error('Invalid message');
  return {
    id: data._id, sender: isPublicId(sender) ? sender : null,
    text: typeof data.text === 'string' ? data.text : '', at: timestamp,
    read: data.status === 'read', hasImages: Array.isArray(data.images) && data.images.length > 0,
  };
}

export function decodeMessages(value: unknown) {
  if (!Array.isArray(value)) throw new Error('Expected messages');
  return value.map(decodeMessage);
}
