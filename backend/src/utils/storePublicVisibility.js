import StoreProfile from "../models/StoreProfile.js";
import StoreSubscription from "../models/StoreSubscription.js";
import { applySeoQueryTimeout } from "../services/seoCache.js";
import User from "../models/User.js";

export function isPublicStoreEligible(storeProfile, subscription, now = new Date()) {
  return Boolean(
    storeProfile?.status === "active"
    && StoreSubscription.getStoreSubscriptionStatus(subscription, now) === "active"
  );
}

export async function getPublicStoreProfileIds(now = new Date(), { maxTimeMS } = {}) {
  let storesQuery = StoreProfile.find({ status: "active" });
  let subscriptionsQuery;
  if (Number.isSafeInteger(maxTimeMS) && maxTimeMS > 0) {
    storesQuery = applySeoQueryTimeout(storesQuery, maxTimeMS);
  }
  const stores = await storesQuery.select("_id status").lean();
  if (!stores.length) return [];

  const storeIds = stores.map((store) => store._id);
  subscriptionsQuery = StoreSubscription.find({ storeId: { $in: storeIds } });
  if (Number.isSafeInteger(maxTimeMS) && maxTimeMS > 0) {
    subscriptionsQuery = applySeoQueryTimeout(subscriptionsQuery, maxTimeMS);
  }
  const subscriptions = await subscriptionsQuery
    .sort({ createdAt: -1, _id: -1 })
    .select("storeId status endDate")
    .lean();
  const latestByStore = new Map();
  for (const subscription of subscriptions) {
    const id = String(subscription.storeId);
    if (!latestByStore.has(id)) latestByStore.set(id, subscription);
  }

  return stores
    .filter((store) => isPublicStoreEligible(store, latestByStore.get(String(store._id)), now))
    .map((store) => store._id);
}

export async function getVerifiedPublicStores(beforeId, now = new Date()) {
  const pageSize = 12;
  const filter = { status: "active" };
  if (beforeId) filter._id = { $lt: beforeId };

  const stores = await StoreProfile.aggregate([
    { $match: filter },
    { $sort: { _id: -1 } },
    { $project: { userId: 1, storeName: 1, slug: 1, logo: 1, cover: 1 } },
    {
      $lookup: {
        from: User.collection.name,
        localField: "userId",
        foreignField: "_id",
        pipeline: [
          {
            $match: {
              verificationStatus: "verified",
              verificationExpiryDate: { $gt: now },
              isDisabled: { $ne: true },
              isDeleted: { $ne: true }
            }
          },
          { $project: { _id: 1 } }
        ],
        as: "verifiedOwner"
      }
    },
    { $match: { "verifiedOwner.0": { $exists: true } } },
    {
      $lookup: {
        from: StoreSubscription.collection.name,
        localField: "_id",
        foreignField: "storeId",
        pipeline: [
          { $sort: { createdAt: -1, _id: -1 } },
          { $limit: 1 },
          { $match: { status: "active", $or: [{ endDate: null }, { endDate: { $gt: now } }] } },
          { $project: { _id: 1 } }
        ],
        as: "publicSubscription"
      }
    },
    { $match: { "publicSubscription.0": { $exists: true } } },
    { $limit: pageSize + 1 },
    {
      $project: {
        storeName: 1,
        slug: 1,
        image: { $ifNull: [{ $cond: ["$logo", "$logo", null] }, "$cover", null] }
      }
    }
  ]);
  const items = stores.slice(0, pageSize);
  return {
    items,
    nextCursor: stores.length > pageSize ? String(items.at(-1)._id) : null
  };
}

export function applyPublicStoreFilter(filter, storeProfileIds) {
  const existingAnd = Array.isArray(filter.$and) ? filter.$and : [];
  const withoutAnd = { ...filter };
  delete withoutAnd.$and;

  return {
    ...withoutAnd,
    $and: [
      ...existingAnd,
      {
        $or: [
          { storeProfileId: null },
          { storeProfileId: { $exists: false } },
          {
            storeProfileId: { $in: storeProfileIds },
            isVisible: { $ne: false }
          }
        ]
      }
    ]
  };
}
