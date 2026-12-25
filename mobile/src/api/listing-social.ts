import { asRecord } from './contracts.ts';
import { isPublicId } from './marketplace.ts';

export function decodeListingComment(value: unknown) {
  const item = asRecord(value);
  if (!isPublicId(item?._id) || typeof item.text !== 'string') throw new Error('Invalid comment');
  const author = asRecord(item.userId)?.name;
  return { id: item._id, author: typeof author === 'string' ? author : '', text: item.text };
}

export function decodeListingComments(value: unknown) {
  const data = asRecord(value);
  if (!Array.isArray(data?.items) || typeof data.page !== 'number' || typeof data.pages !== 'number') {
    throw new Error('Invalid comment page');
  }
  return { items: data.items.map(decodeListingComment), page: data.page, pages: data.pages };
}

function score(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 5 ? value : null;
}

export function decodeSellerReviews(value: unknown) {
  const data = asRecord(value);
  if (!Array.isArray(data?.items)) throw new Error('Invalid reviews');
  const stats = asRecord(data.stats);
  return {
    average: score(stats?.avgRating),
    reliability: score(stats?.avgReliability),
    communication: score(stats?.avgCommunication),
    delivery: score(stats?.avgDeliverySpeed),
    items: data.items.flatMap((raw) => {
      const item = asRecord(raw);
      if (!isPublicId(item?._id)) return [];
      const buyer = asRecord(item.buyerId)?.name;
      return [{ id: item._id, buyer: typeof buyer === 'string' ? buyer : '',
        comment: typeof item.comment === 'string' ? item.comment : '', rating: score(item.rating) }];
    }),
  };
}
