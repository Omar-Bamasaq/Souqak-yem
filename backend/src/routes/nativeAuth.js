import { Router, json } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { verifyAccessToken } from "../config/jwt.js";
import User from "../models/User.js";
import Ad from "../models/Ad.js";
import StoreProfile from "../models/StoreProfile.js";
import { auctionBidPipeline, auctionMinePipeline, auctionCancelPipeline, auctionCompletionPipeline,
  auctionCreatePipeline, auctionDocumentPipeline, auctionSubmitPipeline, auctionEditPipeline, readOwnAuction } from "./auctions.js";
import { readWelcomePromotion, activateWelcomePromotion } from "./ads.js";
import { readWalletBalance, readWalletTransactions, readWithdrawals, requestWithdrawal, withdrawalMiddleware } from "./wallets.js";
import { createUserBankAccount, listUserBankAccounts } from "./userBankAccounts.js";
import { findWalletWithdrawal, isWithdrawalKey } from "../services/walletWithdrawal.js";
import { readBuyerOrders, readSellerOrders, readSecureOrder, openSecureOrderConversation, readSecureReceipt, requireSecureReviewOrder, secureOrderCreate, secureOrderApprove, secureOrderReject,
  secureOrderPay, secureOrderShip, secureOrderDelivery, secureOrderDispute } from "./orders.js";
import { submitReview } from "./reviews.js";
import { readSellerAnalytics } from "./sellerAnalytics.js";
import { readPurchaseRequests, submitPurchaseRequest } from "./purchaseRequests.js";
import { deleteDraftAction, readDraftActions, resumeDraftAction, saveDraftAction } from "./draftActions.js";
import { uploadReceipt, uploadVerificationDocs } from "../middleware/upload.js";
import { readVerificationRequests, submitVerificationRequest } from "./verificationRequests.js";
import { requireRole } from "../middleware/roles.js";
import { draftActionWritePauseMiddleware } from "../services/draftActionWritePause.js";
import { readReferralSummary, readReferralCommissions, readReferralRelationships } from "./referrals.js";
import { platformReviewSubmission } from "./platformReviews.js";
import { createQuoteRequest, listOwnQuoteOffers, listOwnQuotes, quoteUpload, readQuoteRequest, reportQuoteRequest,
  selectQuoteOffer, submitQuoteOffer, updateQuoteStatus } from "./quoteRequests.js";
import { acceptDigitalQuote, createDigitalOrder, digitalPaymentMiddleware, readDigitalOrders, readDigitalReceipt, submitDigitalPayment } from "./walletServices.js";
import { bookingUpload, listOwnBookingServices, listOwnBookingRatings, submitBookingService, rateBookingService } from "./bookings.js";
import { listNativeAdminMessages, markNativeAdminMessageRead } from "./adminMessages.js";
import { previewStoreDesign, publishStoreDesign, readStoreDesign, saveStoreDesign, StoreDesignError } from "../services/storeDesigns.js";
import { createStoreDesignRouters } from "./storeDesigns.js";
import { storeDesignContract } from "../utils/storeDesignContract.js";
import { addStoreCartItem, checkoutStoreCart, storeCheckoutReceiptUpload, listOwnerStoreOrders, markOwnerStoreOrderNotificationsRead, readOwnerStoreOrder,
  readOwnerStoreOrderReceipt, readStoreCart, removeStoreCartItem, updateOwnerStoreOrderStatus, updateStoreCartItem } from "./storeCommerce.js";
import { securityHeaders, botDetection } from "../middleware/security.js";
import { createAuthSession, isAuthSessionActive, revokeNativeRefreshSession, rotateRefreshSession } from "../services/authSessions.js";
import { canUseEmailAccountRecovery, findLoginAccount, recordFailedLogin, verifyLoginPassword } from "../services/loginCredentials.js";
import { isValidPassword } from "../utils/securityRules.js";
import {
  changeAccountPassword, deleteAccount, finishEmailRecovery, registerByPhone, replaceAccountPassword,
  requestEmailRecovery, requestPersonalRecovery, updateAccountProfile,
} from "./auth.js";
import { phoneVerificationStatus, requestPhoneVerification, verifyPhone } from "./phoneVerification.js";
import { favoriteStatus, listFavorites, toggleFavorite } from "./favorites.js";
import {
  adCommentLimit, adCreationPipeline, adEditingPipeline, adReportLimit, closeAd, deleteAd, listNativeSaleBuyers, listOwnAds,
  postNativeAdComment, readOwnAd, removeAdImage, reportAd, republishAd, trackNativeAdContact, validateAdComment, validateAdReport,
} from "./ads.js";
import {
  closeConversationSale, conversationSendLimit, listConversationMessages, listConversations, markConversationRead,
  hideConversation, hideConversationMessage, muteConversation, openAdConversation, pinConversation,
  readConversation, readConversationAttachment, requireConversationParticipant, sendConversationMessage,
  unmuteConversation, unpinConversation,
} from "./conversations.js";
import { blockUser, listBlockedUsers, unblockUser } from "./blocks.js";
import { sellerFollowStatus, toggleSellerFollow } from "./followsUsers.js";
import { reportSeller, sellerReportLimit } from "./sellers.js";
import { checkStoreSlug, nativeStoreMediaPipeline, readOwnerStoreProfile, readStoreOwnerOverview, readStoreOwnerProducts, requestStoreRenewal, storeRegistrationPipeline, storeRenewalUpload, updateStoreSettings } from "./stores.js";
import { uploadMessageImages } from "../middleware/upload.js";
import { nativeBrokerage } from "./brokerage.js";
import { nativeAdministrativeCampaigns } from "./campaigns.js";
import { expoPushToken, nativePushAvailable, registerNativePushDevice, unregisterNativePushDevice } from "../services/nativePush.js";
import { recordAdministrativeCampaignPushClick } from "../services/adminCampaignPush.js";
import { deleteSupportConversation, readSupportAttachment, readSupportFaqs, readSupportMessages, sendSupportMessage } from "./support.js";
import { rejectClientSuppliedAttachmentRefs } from "../middleware/messageAttachments.js";
import {
  clearNotifications, deleteNotification, listNotifications, markAllNotificationsRead,
  markNotificationRead, notificationUnreadCount,
} from "./notifications.js";

const router = Router();
const context = { appType: "native", storeProfileId: null };
const credentials = z.strictObject({
  mode: z.enum(["email", "identifier"]),
  identifier: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(256),
});
const refresh = z.strictObject({ refreshToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });
const fail = (res, status, code) => res.status(status).json({ code });
const profile = (user) => ({
  id: String(user._id), name: user.name, email: user.email.endsWith("@phone.local") ? null : user.email,
  phone: user.phone ?? null, phoneVerifiedAt: user.phoneVerifiedAt ?? null,
  canManageListingPublication: ["seller", "admin"].includes(user.role),
});
const tokens = (session) => ({ accessToken: session.accessToken, refreshToken: session.refreshToken });
const limit = (max, windowMs) => rateLimit({
  limit: max, windowMs, standardHeaders: true, legacyHeaders: false,
  message: { code: "RATE_LIMITED" },
});
const safe = (handler) => async (req, res, next) => {
  try { await handler(req, res, next); } catch (error) { next(error); }
};

router.use(securityHeaders, botDetection);
router.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  if (process.env.NODE_ENV === "production" && !req.secure) return fail(res, 403, "HTTPS_REQUIRED");
  if (req.headers.cookie !== undefined || req.headers.origin !== undefined ||
      req.headers["sec-fetch-site"] !== undefined || req.headers["x-souqak-store-pwa-id"] !== undefined) {
    return fail(res, 403, "NATIVE_REQUEST_REQUIRED");
  }
  const multipartPath = /^\/listings(?:\/[a-f\d]{24}\/edit)?$|^\/conversations\/[a-f\d]{24}\/messages$|^\/store-owner\/(?:products\/[a-f\d]{24}\/edit|renew)$|^\/store-cart\/checkout\/[a-f\d]{24}$|^\/studio-assets\/[a-f\d]{24}\/media$/i.test(req.path);
  const digitalPayment = /^\/commerce\/digital-orders\/[a-f\d]{24}\/payment$/i.test(req.path);
  const secureOrderUpload = /^\/commerce\/secure-orders\/[a-f\d]{24}\/(pay|ship|review)$/i.test(req.path);
  const auctionUpload = /^\/auctions(?:\/[a-f\d]{24}\/(?:edit|documents))?$/i.test(req.path);
  const commerceUpload = digitalPayment || secureOrderUpload || auctionUpload || ["/commerce/quotes", "/commerce/wallet/withdrawals", "/commerce/promotions", "/store-owner/settings/media", "/seller-verification", "/store-registration"].includes(req.path);
  if (req.method === "POST" && !req.is("application/json") && !((multipartPath || commerceUpload || req.path === "/bookings" || req.path === "/support/messages") && req.is("multipart/form-data"))) {
    return fail(res, 415, "JSON_REQUIRED");
  }
  next();
});
const accountJSON = json({ limit: "4kb" });
const studioJSON = json({ limit: "96kb" });
const storeSettingsJSON = json({ limit: "16kb" });
router.use(limit(90, 60_000), (req, res, next) =>
  (req.method === "POST" && /^\/store-studio\/[a-f\d]{24}\/(?:draft|preview)$/i.test(req.path)
    ? studioJSON : req.method === "POST" && req.path === "/store-owner/settings" ? storeSettingsJSON : accountJSON)(req, res, next));

const loginLimit = limit(20, 15 * 60_000);
const body = (schema) => (req, res, next) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "INVALID_INPUT");
  req.body = parsed.data;
  next();
};
const authenticateCredentials = safe(async (req, res, next) => {
  const { mode, identifier, password } = req.body;
  if (mode === "email" && !z.email().safeParse(identifier).success) return fail(res, 400, "INVALID_INPUT");
  const user = await findLoginAccount(identifier, mode);
  if (!user) return fail(res, 401, "INVALID_CREDENTIALS");
  if (user.isDisabled || user.isDeleted) return fail(res, 403, "ACCOUNT_UNAVAILABLE");
  if (user.lockUntil > new Date()) return fail(res, 403, "ACCOUNT_LOCKED");
  if (mode === "email" && !canUseEmailAccountRecovery(user)) return fail(res, 403, "USE_PHONE_OR_USERNAME");

  const match = await verifyLoginPassword(user, password, mode === "identifier" || req.path === "/required-password");
  if (!match) {
    await recordFailedLogin(user);
    return fail(res, 401, "INVALID_CREDENTIALS");
  }
  if (user.temporaryPassword === password && !(user.temporaryPasswordExpiresAt > new Date())) {
    return fail(res, 401, "INVALID_CREDENTIALS");
  }
  req.account = user;
  req.requiresPasswordChange = user.mustResetPassword || Boolean(user.temporaryPassword);
  next();
});

router.post("/login", loginLimit, body(credentials), authenticateCredentials, safe(async (req, res) => {
  const user = req.account;
  if (req.requiresPasswordChange) return fail(res, 403, "PASSWORD_RESET_REQUIRED");
  const updated = await User.updateOne({
    _id: user._id, password: user.password,
    $expr: { $eq: [{ $ifNull: ["$authVersion", 0] }, user.authVersion ?? 0] },
    isDisabled: { $ne: true }, isDeleted: { $ne: true }, mustResetPassword: { $ne: true },
    temporaryPassword: { $in: [null, ""] },
    $or: [{ lockUntil: null }, { lockUntil: { $lte: new Date() } }],
  }, { $set: { loginAttempts: 0, lastLoginAt: new Date(), lastLoginIp: req.ip }, $unset: { lockUntil: 1 } });
  if (!updated.matchedCount) return fail(res, 403, "ACCOUNT_UNAVAILABLE");
  return res.json(tokens(await createAuthSession({ user, context })));
}));

router.post("/refresh", limit(30, 60_000), safe(async (req, res) => {
  const parsed = refresh.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "INVALID_INPUT");
  const result = await rotateRefreshSession(parsed.data.refreshToken, context);
  if (result.status === "rotated") return fail(res, 409, "SESSION_TOKEN_ROTATED");
  if (result.status !== "ok") return fail(res, 401, "SESSION_REVOKED");
  return res.json(tokens(result));
}));

const requireSession = safe(async (req, res, next) => {
  const token = /^Bearer ([A-Za-z0-9._-]+)$/.exec(req.get("authorization") ?? "")?.[1];
  if (!token) return fail(res, 401, "SESSION_REVOKED");
  let claims;
  try { claims = verifyAccessToken(token, { allowNative: true }); } catch (error) {
    return fail(res, 401, error.name === "TokenExpiredError" ? "TOKEN_EXPIRED" : "SESSION_REVOKED");
  }
  if (claims.appType !== "native" || !claims.sid || !(await isAuthSessionActive(claims.sid, claims.id))) {
    return fail(res, 401, "SESSION_REVOKED");
  }
  const user = await User.findById(claims.id)
    .select("name email phone phoneVerifiedAt role isDisabled isDeleted mustResetPassword temporaryPassword verificationStatus verificationExpiryDate nativeCampaignPushConsent").lean();
  if (!user || user.isDisabled || user.isDeleted) return fail(res, 403, "ACCOUNT_UNAVAILABLE");
  if (user.mustResetPassword || user.temporaryPassword) return fail(res, 403, "PASSWORD_RESET_REQUIRED");
  req.user = { id: claims.id };
  req.nativeAccount = true;
  req.nativeSessionId = claims.sid;
  req.account = user;
  next();
});

router.get("/me", requireSession, (req, res) => res.json({ user: profile(req.account) }));
router.get("/push/config", requireSession, (req, res) => res.json({
  available: nativePushAvailable(), campaignConsent: req.account.nativeCampaignPushConsent === true
}));
router.post("/push/campaign-consent", requireSession, limit(6, 60_000), body(z.strictObject({ enabled: z.boolean() })),
  safe(async (req, res) => {
    if (req.body.enabled && !nativePushAvailable()) return fail(res, 503, "NATIVE_PUSH_UNAVAILABLE");
    await User.updateOne({ _id: req.user.id }, { $set: { nativeCampaignPushConsent: req.body.enabled } });
    return res.json({ enabled: req.body.enabled });
  }));
router.post("/push/register", requireSession, limit(6, 60_000),
  body(z.strictObject({ token: z.string().regex(expoPushToken), platform: z.enum(["android", "ios"]),
    appVersion: z.string().regex(/^\d+\.\d+\.\d+(?:[-+][a-z\d.-]+)?$/i).max(32).optional()
  })), safe(registerNativePushDevice));
router.post("/push/unregister", requireSession, limit(6, 60_000),
  body(z.strictObject({})), safe(unregisterNativePushDevice));
router.post("/push/campaign-click", requireSession, limit(30, 60_000),
  body(z.strictObject({ jobId: z.string().regex(/^[a-f\d]{24}$/i) })), safe(async (req, res) => {
    res.json(await recordAdministrativeCampaignPushClick({ jobId: req.body.jobId, userId: req.user.id, platform: "native" }));
  }));
router.use("/brokerage", requireSession, nativeBrokerage);
router.use("/administrative-campaigns", limit(60, 60_000), (req, res, next) => {
  req.nativeCampaign = true;
  if (req.get("Authorization") !== undefined) return requireSession(req, res, next);
  return next();
}, nativeAdministrativeCampaigns);
const requireStoreOwnerRole = (req, res, next) => ["user", "seller", "buyer", "admin"].includes(req.account.role)
  ? next() : fail(res, 403, "FORBIDDEN");
router.get("/store-owner/overview", requireSession, requireStoreOwnerRole, readStoreOwnerOverview);
router.get("/store-owner/products", requireSession, requireStoreOwnerRole, readStoreOwnerProducts);
const objectId = z.string().regex(/^[a-f\d]{24}$/i);
router.get("/store-owner/settings", requireSession, requireStoreOwnerRole, (req, res) => readOwnerStoreProfile(req, res, true));
router.post("/store-owner/settings/media", requireSession, requireStoreOwnerRole, ...nativeStoreMediaPipeline);
router.post("/store-owner/settings", requireSession, requireStoreOwnerRole, body(z.strictObject({
  description: z.string().max(2000).optional(), location: z.string().max(200).optional(),
  phone: z.string().max(32).optional(), email: z.string().max(254).optional(),
  notificationEmail: z.string().max(254).optional(), deliveryAvailable: z.boolean().optional(),
  governorateId: z.union([objectId, z.literal("")]).optional(), cityId: z.union([objectId, z.literal("")]).optional(),
  customCityName: z.string().max(80).optional(), lat: z.string().max(24).optional(), lng: z.string().max(24).optional(),
  primaryColor: z.string().regex(/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i).optional(), selectedCategories: z.array(objectId).max(50).optional(),
  bankAccounts: z.array(z.strictObject({ _id: objectId.optional(), bankName: z.string().max(120), accountHolderName: z.string().max(120),
    accountNumber: z.string().max(100), currency: z.enum(["YER", "SAR", "USD"]) })).max(20).optional(),
  phones: z.array(z.strictObject({ type: z.enum(["mobile", "phone"]), value: z.string().max(32) })).max(5).optional(),
  whatsapp: z.array(z.strictObject({ type: z.literal("whatsapp"), value: z.string().max(32) })).max(5).optional(),
  social: z.strictObject({ facebook: z.string().max(300), instagram: z.string().max(300), tiktok: z.string().max(300),
    youtube: z.string().max(300), whatsappChannel: z.string().max(300) }).optional(),
})), updateStoreSettings);
router.post("/store-owner/renew", requireSession, storeRenewalUpload, requestStoreRenewal);
const favoriteAdId = (req, res, next) => /^[a-f\d]{24}$/i.test(req.params.adId)
  ? next() : fail(res, 400, "INVALID_INPUT");
router.get("/favorites", requireSession, listFavorites);
router.get("/favorites/:adId", requireSession, favoriteAdId, favoriteStatus);
router.post("/favorites/:adId", requireSession, favoriteAdId, body(z.strictObject({})), toggleFavorite);
const resourceId = (req, res, next) => objectId.safeParse(req.params.id).success
  ? next() : fail(res, 400, "INVALID_INPUT");
const studioRequest = (handler) => safe(async (req, res) => {
  try { res.json(await handler(req)); }
  catch (error) {
    if (error instanceof StoreDesignError) return fail(res, error.status, error.code);
    throw error;
  }
});
router.get("/store-studio/:id/draft", requireSession, resourceId,
  studioRequest((req) => readStoreDesign(req.params.id, req.user.id)));
router.post("/store-studio/:id/draft", requireSession, resourceId,
  body(z.strictObject({ expectedRevision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 1), design: storeDesignContract })),
  studioRequest((req) => saveStoreDesign(req.params.id, req.user.id, req.body)));
router.post("/store-studio/:id/publish", requireSession, resourceId,
  body(z.strictObject({ expectedRevision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 1) })),
  studioRequest((req) => publishStoreDesign(req.params.id, req.user.id, {
    expectedRevision: req.body.expectedRevision, key: `native-publish-${req.body.expectedRevision}`,
  })));
router.post("/store-studio/:id/preview", requireSession, resourceId,
  body(z.strictObject({ design: storeDesignContract })),
  studioRequest((req) => previewStoreDesign(req.params.id, req.user.id, req.body.design)));
router.post("/store-studio/:id/restore", requireSession, resourceId,
  body(z.strictObject({ expectedRevision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 1),
    releaseId: z.string().regex(/^[a-zA-Z0-9_-]{8,80}$/) })),
  studioRequest((req) => publishStoreDesign(req.params.id, req.user.id, {
    expectedRevision: req.body.expectedRevision, restoreId: req.body.releaseId,
    key: `native-restore-${req.body.expectedRevision}`,
  })));
const studioAssets = createStoreDesignRouters({ authenticate: requireSession });
router.use("/studio-assets", (req, res, next) => {
  if ((req.method === "GET" || req.method === "POST") && /^\/[a-f\d]{24}\/media$/i.test(req.path)) {
    return studioAssets.owner(req, res, next);
  }
  if (req.method === "GET" && /^\/store-design-preview\/[a-f\d]{24}\/[a-f\d]{24}\/(thumb|med|full)$/i.test(req.path)) {
    return studioAssets.files(req, res, next);
  }
  return fail(res, 404, "NOT_FOUND");
});
router.post("/ads/:id/report", requireSession, adReportLimit, resourceId, validateAdReport, reportAd);
router.post("/ads/:id/comments", requireSession, adCommentLimit, resourceId, validateAdComment, postNativeAdComment);
router.post("/auctions/:id/bids", requireSession, ...auctionBidPipeline);
router.get("/auctions/mine", requireSession, ...auctionMinePipeline);
router.get("/auctions/mine/:id", requireSession, resourceId, readOwnAuction);
router.post("/auctions", requireSession, ...auctionCreatePipeline);
router.post("/auctions/:id/edit", requireSession, ...auctionEditPipeline);
router.post("/auctions/:id/documents", requireSession, ...auctionDocumentPipeline);
router.post("/auctions/:id/submit", requireSession, ...auctionSubmitPipeline);
router.post("/auctions/:id/cancel", requireSession, ...auctionCancelPipeline);
router.post("/auctions/:id/completion", requireSession, ...auctionCompletionPipeline);
router.get("/bookings/mine", requireSession, listOwnBookingServices);
router.get("/commerce/wallet", requireSession, readWalletBalance);
router.get("/commerce/wallet/withdrawals", requireSession, readWithdrawals);
router.post("/commerce/wallet/withdrawals/result", requireSession, safe(async (req, res) => {
  const key = req.body?.idempotencyKey;
  if (!isWithdrawalKey(key)) return res.status(400).json({ error: "مفتاح السحب غير صالح." });
  const result = await findWalletWithdrawal(req.user.id, key);
  if (!result) return res.status(404).json({ error: "لم تُسجل نتيجة لهذا الطلب بعد." });
  return res.json(result);
}));
router.get("/commerce/wallet/bank-accounts", requireSession, listUserBankAccounts);
router.post("/commerce/wallet/bank-accounts", requireSession, createUserBankAccount);
const useAccountRole = (req, _res, next) => {
  req.user.role = req.account.role;
  next();
};
router.post("/commerce/wallet/withdrawals", requireSession, useAccountRole, ...withdrawalMiddleware, (req, res) => requestWithdrawal(req, res, { requireKey: true }));
router.get("/commerce/account-statistics", requireSession, useAccountRole, requireRole(["seller", "user", "admin"]), readSellerAnalytics);
router.get("/commerce/promotions", requireSession, readPurchaseRequests);
router.get("/subscriptions", requireSession, (req, res) => readPurchaseRequests(req, res, { all: true }));
router.get("/store-registration/slug/:slug", requireSession, checkStoreSlug);
router.get("/store-registration/drafts", requireSession, (req, res) => readDraftActions(req, res, { types: ["store_creation", "family_production_registration"] }));
router.post("/store-registration/drafts", requireSession, body(z.strictObject({ type: z.enum(["store_creation", "family_production_registration"]),
  id: objectId.optional(), planId: objectId, currentStep: z.literal(4), data: z.record(z.string(), z.unknown()) })), saveDraftAction);
router.post("/store-registration", requireSession, useAccountRole, ...storeRegistrationPipeline);
router.get("/seller-verification", requireSession, readVerificationRequests);
router.post("/seller-verification", requireSession, useAccountRole, requireRole(["seller", "user"]), uploadVerificationDocs, submitVerificationRequest);
router.get("/commerce/promotions/welcome", requireSession, readWelcomePromotion);
router.post("/commerce/promotions/welcome", requireSession, body(z.strictObject({ adId: objectId })), activateWelcomePromotion);
router.get("/commerce/promotion-drafts", requireSession, readDraftActions);
router.get("/commerce/digital-drafts", requireSession, (req, res) => readDraftActions(req, res, { types: ["wallet_service_catalog"] }));
router.get("/commerce/digital-drafts/:id", requireSession, resourceId, (req, res) => resumeDraftAction(req, res, { type: "wallet_service_catalog" }));
router.post("/commerce/digital-drafts", requireSession, body(z.strictObject({ id: objectId.optional(), serviceId: objectId, sectionId: objectId.optional(), data: z.record(z.string(), z.unknown()) })),
  (req, _res, next) => { req.body = { ...req.body, type: "wallet_service_catalog", currentStep: 2 }; next(); }, saveDraftAction);
router.post("/commerce/promotion-drafts", requireSession, body(z.strictObject({ id: objectId.optional(), adId: objectId, planId: objectId })),
  (req, _res, next) => { req.body = { ...req.body, type: "featured_ad_upgrade", currentStep: 2, data: {} }; next(); }, saveDraftAction);
router.post("/commerce/promotion-drafts/:id/discard", requireSession, resourceId, deleteDraftAction);
router.post("/commerce/promotions", requireSession, useAccountRole, requireRole(["seller", "user"]), draftActionWritePauseMiddleware, uploadReceipt, submitPurchaseRequest);
router.get("/commerce/secure-orders/buyer", requireSession, readBuyerOrders);
router.get("/commerce/secure-orders/seller", requireSession, readSellerOrders);
router.get("/commerce/secure-orders/:id", requireSession, resourceId, readSecureOrder);
router.post("/commerce/secure-orders", requireSession, useAccountRole, ...secureOrderCreate);
router.post("/commerce/secure-orders/:id/approve", requireSession, useAccountRole, ...secureOrderApprove);
router.post("/commerce/secure-orders/:id/reject", requireSession, useAccountRole, ...secureOrderReject);
router.post("/commerce/secure-orders/:id/pay", requireSession, useAccountRole, ...secureOrderPay);
router.post("/commerce/secure-orders/:id/ship", requireSession, useAccountRole, ...secureOrderShip);
router.post("/commerce/secure-orders/:id/confirm-delivery", requireSession, useAccountRole, ...secureOrderDelivery);
router.post("/commerce/secure-orders/:id/dispute", requireSession, ...secureOrderDispute);
router.post("/commerce/secure-orders/:id/conversation", requireSession, resourceId, safe(openSecureOrderConversation));
router.get("/commerce/secure-orders/:id/receipts/:filename", requireSession, resourceId, safe(readSecureReceipt));
router.post("/commerce/secure-orders/:id/review", requireSession, resourceId, safe(requireSecureReviewOrder), ...submitReview);
router.get("/commerce/digital-orders", requireSession, readDigitalOrders);
router.get("/commerce/digital-orders/:id/receipts/:filename", requireSession, resourceId, safe(readDigitalReceipt));
router.post("/commerce/digital-orders", requireSession, createDigitalOrder);
router.post("/commerce/digital-orders/:id/accept-quote", requireSession, resourceId, acceptDigitalQuote);
router.post("/commerce/digital-orders/:id/payment", requireSession, resourceId, ...digitalPaymentMiddleware, submitDigitalPayment);
router.get("/commerce/wallet/transactions", requireSession, readWalletTransactions);
router.get("/commerce/referrals", requireSession, readReferralSummary);
router.get("/commerce/referrals/commissions", requireSession, safe(readReferralCommissions));
router.get("/commerce/referrals/relationships", requireSession, safe(readReferralRelationships));
router.post("/platform-reviews", requireSession, body(z.strictObject({ rating: z.number().int().min(1).max(5), comment: z.string().max(1000),
  category: z.enum(["GENERAL", "UI_UX", "PERFORMANCE", "FEATURE_REQUEST", "BUG_REPORT", "SUPPORT"]), isAnonymous: z.boolean() })),
  (req, _res, next) => { req.body.platform = "mobile"; next(); }, ...platformReviewSubmission);
router.get("/commerce/quotes/mine", requireSession, listOwnQuotes);
router.get("/commerce/quotes/offers/mine", requireSession, listOwnQuoteOffers);
router.get("/commerce/quotes/:id", requireSession, resourceId, (req, res) => readQuoteRequest(req, res, { selectedContactOnly: true }));
router.post("/commerce/quotes", requireSession, ...quoteUpload, createQuoteRequest);
router.post("/commerce/quotes/:id/report", requireSession, resourceId, (req, res) => reportQuoteRequest(req, res, { includeItem: false }));
router.post("/commerce/quotes/:id/status", requireSession, resourceId, updateQuoteStatus);
router.post("/commerce/quotes/:id/select-offer/:offerId", requireSession, resourceId, selectQuoteOffer);
router.post("/commerce/quotes/:id/offer", requireSession, resourceId, submitQuoteOffer);
router.get("/bookings/my-ratings", requireSession, listOwnBookingRatings);
router.post("/bookings", requireSession, bookingUpload, submitBookingService);
router.post("/bookings/:id/rating", requireSession, resourceId,
  body(z.strictObject({ stars: z.number().int().min(1).max(5) })), rateBookingService);
router.post("/ads/:id/contact-click", requireSession, resourceId,
  body(z.strictObject({ type: z.enum(["phone", "whatsapp"]) })), trackNativeAdContact);
router.post("/ads/:id/guest-contact-click", limit(12, 60_000), resourceId,
  body(z.strictObject({ type: z.enum(["phone", "whatsapp"]) })), trackNativeAdContact);
router.get("/conversations", requireSession, listConversations);
router.post("/conversations/open", requireSession, body(z.strictObject({ adId: objectId })), openAdConversation);
router.get("/conversations/:id/messages", requireSession, resourceId, listConversationMessages);
router.get("/conversations/:id/attachments/:filename", requireSession, resourceId, readConversationAttachment);
router.post("/conversations/:id/messages", requireSession, resourceId, conversationSendLimit,
  requireConversationParticipant, uploadMessageImages.array("images", 5), rejectClientSuppliedAttachmentRefs,
  body(z.strictObject({ text: z.string().trim().max(1600).optional() })), sendConversationMessage);
router.post("/conversations/:id/read", requireSession, resourceId, body(z.strictObject({})), markConversationRead);
const emptyBody = body(z.strictObject({}));
router.get("/support/faqs", requireSession, readSupportFaqs);
router.get("/support/messages", requireSession, readSupportMessages);
router.get("/support/attachments/:filename", requireSession, readSupportAttachment);
router.post("/support/messages", requireSession, limit(30, 60_000), uploadMessageImages.array("images", 5), rejectClientSuppliedAttachmentRefs, sendSupportMessage);
router.post("/support/delete", requireSession, emptyBody, deleteSupportConversation);
router.get("/admin-inbox", requireSession, safe(listNativeAdminMessages));
router.post("/admin-inbox/:id/read", requireSession, resourceId, emptyBody, safe(markNativeAdminMessageRead));
const cartQuantity = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
router.get("/store-cart", requireSession, requireStoreOwnerRole, readStoreCart);
router.post("/store-cart/checkout/:orderId", requireSession, requireStoreOwnerRole,
  (req, res, next) => objectId.safeParse(req.params.orderId).success ? next() : fail(res, 400, "INVALID_INPUT"),
  storeCheckoutReceiptUpload, checkoutStoreCart);
router.post("/store-cart/items", requireSession, requireStoreOwnerRole,
  body(z.strictObject({ productId: objectId, quantity: cartQuantity })), addStoreCartItem);
router.post("/store-cart/items/:productId/quantity", requireSession, requireStoreOwnerRole,
  body(z.strictObject({ quantity: cartQuantity })), updateStoreCartItem);
router.post("/store-cart/items/:productId/remove", requireSession, requireStoreOwnerRole, emptyBody, removeStoreCartItem);
router.get("/store-owner/orders", requireSession, requireStoreOwnerRole, listOwnerStoreOrders);
router.get("/store-owner/orders/:orderId", requireSession, requireStoreOwnerRole, readOwnerStoreOrder);
router.get("/store-owner/orders/:orderId/receipt", requireSession, requireStoreOwnerRole, safe(readOwnerStoreOrderReceipt));
router.post("/store-owner/orders/:orderId/status", requireSession, requireStoreOwnerRole,
  body(z.strictObject({ status: z.enum(["processing", "completed", "cancelled"]) })), updateOwnerStoreOrderStatus);
router.post("/store-owner/order-notifications/read", requireSession, requireStoreOwnerRole, emptyBody, markOwnerStoreOrderNotificationsRead);
const followTarget = (req, res, next) => {
  req.params.sellerId = req.params.id;
  next();
};
router.get("/sellers/:id/follow", requireSession, resourceId, followTarget, sellerFollowStatus);
router.post("/sellers/:id/follow", requireSession, resourceId, emptyBody, followTarget, toggleSellerFollow);
router.post("/sellers/:id/report", requireSession, sellerReportLimit, resourceId, validateAdReport, reportSeller);
router.get("/conversations/:id", requireSession, resourceId, readConversation);
router.post("/conversations/:id/close", requireSession, resourceId, body(z.strictObject({
  finalPrice: z.number().positive(),
  finalCurrency: z.enum(["YER_ADEN", "YER_SANAA", "SAR", "USD"])
})), closeConversationSale);
for (const [operation, handler] of Object.entries({
  mute: muteConversation, unmute: unmuteConversation, pin: pinConversation, unpin: unpinConversation, hide: hideConversation,
})) {
  router.post(`/conversations/:id/${operation}`, requireSession, resourceId, emptyBody, handler);
}
router.post("/conversations/:id/messages/:messageId/hide", requireSession, resourceId, emptyBody,
  (req, res, next) => objectId.safeParse(req.params.messageId).success ? next() : fail(res, 400, "INVALID_INPUT"),
  hideConversationMessage);
router.get("/blocks", requireSession, listBlockedUsers);
const blockTarget = (req, res, next) => { req.params.userId = req.params.id; return next(); };
router.post("/blocks/:id/add", requireSession, resourceId, emptyBody, blockTarget, blockUser);
router.post("/blocks/:id/remove", requireSession, resourceId, emptyBody, blockTarget, unblockUser);
router.get("/notifications", requireSession, listNotifications);
router.get("/notifications/unread-count", requireSession, notificationUnreadCount);
router.post("/notifications/read-all", requireSession, emptyBody, markAllNotificationsRead);
router.post("/notifications/clear", requireSession, emptyBody, clearNotifications);
router.post("/notifications/:id/read", requireSession, resourceId, emptyBody, markNotificationRead);
router.post("/notifications/:id/delete", requireSession, resourceId, emptyBody, deleteNotification);
router.get("/listings", requireSession, (req, res, next) => {
  const query = z.strictObject({ status: z.enum(["pending", "approved", "rejected", "sold"]).optional() });
  if (!query.safeParse(req.query).success) return fail(res, 400, "INVALID_INPUT");
  return listOwnAds(req, res, next);
});
router.post("/listings", requireSession, (req, res, next) => {
  if (!["user", "seller", "admin"].includes(req.account.role)) return fail(res, 403, "LISTING_ROLE_REQUIRED");
  req.user.phone = req.account.phone;
  req.user.phoneVerifiedAt = req.account.phoneVerifiedAt;
  return next();
}, ...adCreationPipeline);
const requireOwnListing = safe(async (req, res, next) => {
  if (!await Ad.exists({ _id: req.params.id, userId: req.user.id, storeProfileId: null, isDeleted: { $ne: true } })) {
    return fail(res, 404, "LISTING_UNAVAILABLE");
  }
  return next();
});
const requirePublicationRole = (req, res, next) => ["seller", "admin"].includes(req.account.role)
  ? next() : fail(res, 403, "LISTING_ROLE_REQUIRED");
router.post("/store-owner/products/:id/archive", requireSession, resourceId, requirePublicationRole,
  body(z.strictObject({ ownerStoreType: z.enum(["store", "family-production"]) })),
  (req, res) => { req.body.reason = "archive"; return closeAd(req, res); });
router.post("/listings/:id/archive", requireSession, resourceId, emptyBody, requirePublicationRole, requireOwnListing,
  (req, res) => { req.body.reason = "archive"; return closeAd(req, res); });
router.post("/listings/:id/republish", requireSession, resourceId, emptyBody, requirePublicationRole, requireOwnListing, republishAd);
router.get("/listings/:id/sale-buyers", requireSession, resourceId, requirePublicationRole, requireOwnListing, safe(listNativeSaleBuyers));
router.post("/listings/:id/sold", requireSession, resourceId, body(z.strictObject({ buyerId: objectId.optional() })), requirePublicationRole, requireOwnListing, (req, res) => {
  req.body.reason = "sold";
  return closeAd(req, res);
});
router.post("/listings/:id/delete", requireSession, resourceId, emptyBody, requireOwnListing, deleteAd);
const requireListingEditor = (req, res, next) => ["user", "seller", "admin"].includes(req.account.role)
  ? next() : fail(res, 403, "LISTING_ROLE_REQUIRED");
const quickProductEdit = body(z.strictObject({
  ownerStoreType: z.enum(["store", "family-production"]),
  expectedProductUpdate: z.iso.datetime(),
  price: z.number().nonnegative().optional(),
  isAvailable: z.boolean().optional(),
  inventoryEnabled: z.literal(true).optional(),
  stockQuantity: z.number().int().nonnegative().optional(),
  discountEnabled: z.boolean().optional(),
  discountType: z.enum(["percentage", "fixed"]).optional(),
  discountValue: z.number().positive().optional(),
}));
router.post("/store-owner/products/:id/quick-edit", requireSession, resourceId, requireListingEditor,
  quickProductEdit, ...adEditingPipeline);
const requireOwnedStoreProduct = safe(async (req, res, next) => {
  const type = z.enum(["store", "family-production"]).safeParse(req.query.storeType);
  if (!type.success) return fail(res, 400, "INVALID_INPUT");
  const product = await Ad.findOne({ _id: req.params.id, userId: req.user.id, storeProfileId: { $ne: null },
    isDeleted: { $ne: true } }).select("storeProfileId").lean();
  if (!product?.storeProfileId) return fail(res, 404, "LISTING_UNAVAILABLE");
  const store = await StoreProfile.findOne({ _id: product.storeProfileId, userId: req.user.id,
    ...(type.data === "store" ? { $or: [{ storeType: "store" }, { storeType: { $exists: false } }] }
      : { storeType: type.data }) }).select("_id").lean();
  return store ? next() : fail(res, 404, "LISTING_UNAVAILABLE");
});
router.get("/store-owner/products/:id", requireSession, resourceId, requireListingEditor, requireOwnedStoreProduct, readOwnAd);
router.post("/store-owner/products/:id/edit", requireSession, resourceId, requireListingEditor, requireOwnedStoreProduct,
  ...adEditingPipeline.slice(0, -1),
  (req, res, next) => req.body.ownerStoreType === req.query.storeType && req.body.expectedProductUpdate
    ? next() : fail(res, 400, "INVALID_INPUT"),
  adEditingPipeline.at(-1));
router.post("/store-owner/products/:id/images/remove", requireSession, resourceId, requireListingEditor, requireOwnedStoreProduct,
  body(z.strictObject({ filename: z.string().regex(/^[A-Za-z0-9_-][A-Za-z0-9_.-]+$/).max(255) })),
  (req, res) => { req.params.filename = req.body.filename; return removeAdImage(req, res); });
router.get("/listings/:id", requireSession, resourceId, requireListingEditor, requireOwnListing, readOwnAd);
router.post("/listings/:id/edit", requireSession, resourceId, requireListingEditor, requireOwnListing, ...adEditingPipeline);
router.post("/listings/:id/images/remove", requireSession, resourceId, requireListingEditor, requireOwnListing,
  body(z.strictObject({ filename: z.string().regex(/^[A-Za-z0-9_-][A-Za-z0-9_.-]+$/).max(255) })),
  (req, res) => { req.params.filename = req.body.filename; return removeAdImage(req, res); });

const text = z.string().trim().min(1).max(254);
const passwordInput = z.string().min(1).max(256);
const newPassword = z.string().refine(isValidPassword);
const code = z.string().regex(/^\d{6}$/);
const sensitiveLimit = limit(10, 15 * 60_000);
const recoveryLimit = limit(5, 15 * 60_000);
router.post("/register", limit(5, 60 * 60_000), body(z.strictObject({
  name: text, phone: text, password: newPassword, confirmation: passwordInput, acceptedPolicies: z.literal(true),
  referralCode: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{10}$/).optional(),
}).refine((data) => data.password === data.confirmation)), registerByPhone(true));
router.post("/personal-recovery", recoveryLimit,
  body(z.strictObject({ username: text, phone: text })), requestPersonalRecovery(true));
router.post("/email-recovery", recoveryLimit,
  body(z.strictObject({ email: z.email().max(254) })), requestEmailRecovery(true));
router.post("/email-recovery/reset", sensitiveLimit,
  body(z.strictObject({ email: z.email().max(254), code, newPassword })), finishEmailRecovery(true));
router.post("/required-password", loginLimit, body(credentials.extend({ newPassword })), authenticateCredentials,
  safe(async (req, res) => {
    if (!req.requiresPasswordChange) return fail(res, 403, "PASSWORD_CHANGE_NOT_REQUIRED");
    const user = req.account;
    if (req.body.newPassword === req.body.password || req.body.newPassword === user.temporaryPassword ||
        req.body.newPassword === user.managedAccount?.initialPassword) {
      return fail(res, 400, "PASSWORD_MUST_DIFFER");
    }
    const fields = { mustResetPassword: false, temporaryPassword: null, temporaryPasswordExpiresAt: null };
    if (user.managedAccount?.status === "claim_pending") {
      fields["managedAccount.status"] = "claimed";
      fields["managedAccount.claimedAt"] = new Date();
    }
    if (user.managedAccount?.initialPassword) fields["managedAccount.initialPassword"] = null;
    if (!await replaceAccountPassword(req, user, await bcrypt.hash(req.body.newPassword, 10), fields, {
      temporaryPassword: user.temporaryPassword ?? null,
      mustResetPassword: user.mustResetPassword ? true : { $ne: true },
      $or: [{ lockUntil: null }, { lockUntil: { $lte: new Date() } }],
      ...(user.temporaryPassword === req.body.password ? { temporaryPasswordExpiresAt: { $gt: new Date() } } : {}),
    })) return fail(res, 409, "ACCOUNT_CHANGED");
    return res.json({ ok: true });
  }));
router.post("/profile", requireSession, sensitiveLimit,
  body(z.strictObject({ name: text, phone: text })), updateAccountProfile);
router.post("/change-password", requireSession, sensitiveLimit,
  body(z.strictObject({ currentPassword: passwordInput, newPassword })), changeAccountPassword);
router.post("/delete-account", requireSession, sensitiveLimit,
  body(z.strictObject({ password: passwordInput, confirmation: z.literal("حذف") })), deleteAccount(true));
router.get("/phone-verification", requireSession, phoneVerificationStatus);
router.post("/phone-verification/request", requireSession, limit(10, 15 * 60_000),
  body(z.strictObject({})), requestPhoneVerification);
router.post("/phone-verification/verify", requireSession, limit(20, 15 * 60_000),
  body(z.strictObject({ code })), verifyPhone);

router.post("/logout", safe(async (req, res) => {
  const parsed = refresh.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "INVALID_INPUT");
  await revokeNativeRefreshSession(parsed.data.refreshToken);
  return res.status(204).end();
}));

router.use((_req, res) => fail(res, 404, "NOT_FOUND"));
router.use((error, _req, res, _next) => fail(res, error.status === 400 || error.status === 413 ? error.status : 500, "REQUEST_FAILED"));

export default router;
