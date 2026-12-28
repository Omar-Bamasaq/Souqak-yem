import mongoose from "mongoose";
import Ad from "../models/Ad.js";
import Category from "../models/Category.js";
import Commission from "../models/Commission.js";
import Conversation from "../models/Conversation.js";
import SoldListing from "../models/SoldListing.js";
import User from "../models/User.js";
import { AD_COMMISSION_ENABLED, calculateSellerCommission } from "../config/commission.js";

export const saleError = (status, message) => Object.assign(new Error(message), { status });
export const isSaleAdAvailable = (ad) => !!ad && !ad.sold && !ad.isDeleted && !ad.isArchived &&
  (!ad.adType || ad.adType === "sell") && ["approved", "AVAILABLE"].includes(ad.status);

export async function recordListingSale(input, session, { commissionEnabled = AD_COMMISSION_ENABLED } = {}) {
  const { adId, sellerId, buyerId = null, buyerType = null, price, currency, conversationId = null, followUp = false } = input;
  const ad = await Ad.findById(adId).select("+directSaleTerms").session(session)
    .populate({ path: "categoryId", select: "name", model: Category });
  if (!ad) throw saleError(404, "الإعلان غير موجود");
  if (String(ad.userId) !== String(sellerId)) throw saleError(403, "غير مصرح لك");

  const receipt = ad.directSaleTerms;
  if (receipt) {
    if (String(receipt.buyerId ?? "") !== String(buyerId ?? "") || receipt.buyerType !== buyerType ||
        String(receipt.conversationId ?? "") !== String(conversationId ?? "") ||
        (price > 0 && price !== receipt.price) || (currency && currency !== receipt.currency)) {
      throw saleError(409, "أُتم البيع سابقًا ببيانات مختلفة");
    }
    return { ad, receipt, replayed: true };
  }
  if (!isSaleAdAvailable(ad)) throw saleError(409, "حالة الإعلان لا تسمح بتسجيل البيع.");
  if (buyerId && (String(buyerId) === String(sellerId) ||
      !(await User.exists({ _id: buyerId, isDeleted: { $ne: true }, isDisabled: { $ne: true } }).session(session)))) {
    throw saleError(409, "المشتري غير متاح");
  }
  if (buyerId && !conversationId && !(await Conversation.exists({
    adId, participants: { $all: [sellerId, buyerId] }, type: "DIRECT",
    isDeletedByAdmin: { $ne: true }, isPermanentlyDeleted: { $ne: true }, mergedInto: null
  }).session(session))) {
    throw saleError(409, "المشتري غير مرتبط بمحادثة هذا الإعلان");
  }

  const salePrice = price > 0 ? price : Number(ad.price) || 0;
  const saleCurrency = currency || ad.currency || "YER_ADEN";
  const soldAt = new Date();
  ad.set({
    sold: true, status: "sold", soldAt, buyerId, buyerType,
    directSaleTerms: { price: salePrice, currency: saleCurrency, buyerId, buyerType, conversationId, soldAt },
    ...(followUp ? { followUpStatus: "responded" } : {})
  });
  await ad.save({ session });

  if (commissionEnabled) {
    const commissionAmount = calculateSellerCommission(salePrice, commissionEnabled);
    const [commission] = await Commission.create([{
      adId, sellerId, buyerId, price: salePrice, currency: saleCurrency, commissionAmount,
      status: "unpaid", commissionStatus: "pending_payment", soldAt
    }], { session });
    await SoldListing.create([{
      adId, sellerId, buyerId, title: ad.title, price: salePrice, currency: saleCurrency,
      categoryName: ad.categoryId?.name || "N/A", images: ad.images, commissionId: commission._id,
      commissionAmount, commissionStatus: commission.status, soldAt, buyerType: buyerType || "DIRECT"
    }], { session });
  }

  return { ad, receipt: ad.directSaleTerms, replayed: false };
}

export const completeListingSale = (input) =>
  mongoose.connection.transaction((session) => recordListingSale(input, session));
