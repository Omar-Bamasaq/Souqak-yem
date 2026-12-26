import { asRecord } from './contracts.ts';
import { decodeAd, isPublicId } from './marketplace.ts';

export function decodeSellerProfile(value: unknown) {
  const data = asRecord(value);
  const seller = asRecord(data?.seller);
  if (!isPublicId(seller?._id) || typeof seller.name !== 'string' ||
      !Array.isArray(data?.items) || typeof data.page !== 'number' || typeof data.pages !== 'number') {
    throw new Error('Invalid seller profile');
  }
  return { id: seller._id, name: seller.name, verified: seller.isVerifiedSeller === true,
    page: data.page, pages: data.pages, items: data.items.map(decodeAd) };
}

export function decodeFollowerCount(value: unknown) {
  const count = asRecord(value)?.count;
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) throw new Error('Invalid follower count');
  return count;
}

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
      const buyer = asRecord(item.buyerId);
      const ad = asRecord(item.adId);
      const createdAt = typeof item.createdAt === 'string' ? Date.parse(item.createdAt) : NaN;
      const adId = asRecord(item.adId)?._id;
      return [{ id: item._id, buyer: typeof buyer?.name === 'string' ? buyer.name : '',
        buyerAvatar: typeof buyer?.avatar === 'string' ? buyer.avatar : '',
        adTitle: typeof ad?.title === 'string' ? ad.title : '', adId: isPublicId(ad?._id) ? ad._id : isPublicId(adId) ? adId : null,
        createdAt: Number.isFinite(createdAt) ? createdAt : null,
        images: Array.isArray(item.images) ? item.images.filter((image): image is string => typeof image === 'string' && image.length <= 600).slice(0, 3) : [],
        comment: typeof item.comment === 'string' ? item.comment : '', rating: score(item.rating) }];
    }),
  };
}
