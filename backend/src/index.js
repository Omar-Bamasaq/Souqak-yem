import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { corsOptions, socketAllowRequest } from "./config/cors.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const backendEnv = path.join(process.cwd(), ".env.local");
const rootEnv = path.join(process.cwd(), "..", ".env.local");

if (fs.existsSync(backendEnv)) {
  const r = dotenv.config({ path: backendEnv });
  process.env = { ...r.parsed, ...process.env };
}
if (fs.existsSync(rootEnv)) {
  const r = dotenv.config({ path: rootEnv });
  process.env = { ...r.parsed, ...process.env };
}
const r = dotenv.config();
process.env = { ...r.parsed, ...process.env };

import jwtConfigBootstrap from "./config/jwt.js";
import express from "express";
import cors from "cors";
import morgan from "morgan";
import helmet from "helmet";
import compression from "compression";
import cookieParser from "cookie-parser";
import mongoSanitize from "express-mongo-sanitize";
import xss from "xss-clean";
import hpp from "hpp";
import requestIp from "request-ip";
import { randomUUID } from "node:crypto";
import { securityHeaders, csrfProtection, botDetection } from "./middleware/security.js";
import { logSecurityEvent } from "./utils/logger.js";
import rateLimit from "./middleware/rateLimit.js";
import publicUploads from "./middleware/publicUploads.js";
import { legacyMessageAttachmentGuard, privateMessageAttachmentsRouter } from "./routes/privateMessageAttachments.js";
import authRoutes from "./routes/auth.js";
import nativeAuthRoutes from "./routes/nativeAuth.js";
import { expiredVerificationFields, getExpiredVerificationFilter } from "./services/userVerification.js";
import adminRoutes from "./routes/admin.js";
import messageRoutes from "./routes/messages.js";
import emailRoutes from "./routes/email.js";
import orderRoutes from "./routes/orders.js";
import storeCommerceRoutes from "./routes/storeCommerce.js";
import chatRoutes from "./routes/chats.js";
import commentAdminRoutes from "./routes/comments.js";
import planRoutes from "./routes/plans.js";
import purchaseRoutes from "./routes/purchaseRequests.js";
import bankAccountRoutes from "./routes/bankAccounts.js";
import userBankAccountRoutes from "./routes/userBankAccounts.js";
import adminPlansRoutes from "./routes/adminPlans.js";
import adminMessagesRoutes from "./routes/adminMessages.js";
import verificationRequestsRoutes from "./routes/verificationRequests.js";
import phoneVerificationRoutes from "./routes/phoneVerification.js";
import tagRoutes from "./routes/tags.js";
import commissionsRoutes from "./routes/commissions.js";
import Commission from "./models/Commission.js";
import BrokerageCampaign from "./models/BrokerageCampaign.js";
import { connectDB as connectLocal } from "./lib/mongodb.js";
import adminAdsRoutes from "./routes/adminAds.js";
import adminSettingsRoutes from "./routes/adminSettings.js";
import adminCampaignRoutes from "./routes/adminCampaigns.js";
import campaignRoutes from "./routes/campaigns.js";
import adminCampaignMediaRoutes from "./routes/adminCampaignMedia.js";
import adminCampaignTemplateRoutes from "./routes/adminCampaignTemplates.js";
import adminCampaignPushRoutes from "./routes/adminCampaignPush.js";
import { startAdministrativeCampaignPushWorker } from "./services/adminCampaignPush.js";
import { startNativePushReceiptWorker } from "./services/nativePush.js";
import conversationsRoutes from "./routes/conversations.js";
import notificationsRoutes from "./routes/notifications.js";
import blocksRoutes from "./routes/blocks.js";
import favoritesRoutes from "./routes/favorites.js";
import followsRoutes from "./routes/followsUsers.js";
import attributesRoutes from "./routes/attributes.js";
import filesRoutes from "./routes/files.js";
import governorateRoutes from "./routes/governorates.js";
import cityRoutes from "./routes/cities.js";
import sellersRoutes from "./routes/sellers.js";
import adsRoutes from "./routes/ads.js";
import quoteRequestsRoutes from "./routes/quoteRequests.js";
import bookingsRoutes from "./routes/bookings.js";
import categoryRoutes from "./routes/categories.js";
import categoryAttributeRoutes from "./routes/categoryAttributes.js";
import supportRoutes from "./routes/support.js";
import platformReviewRoutes from "./routes/platformReviews.js";
import reviewRoutes from "./routes/reviews.js";
import walletRoutes from "./routes/wallets.js";
import walletServiceRoutes from "./routes/walletServices.js";
import draftActionRoutes from "./routes/draftActions.js";
import adminEscrowRoutes from "./routes/adminEscrow.js";
import adminAnalyticsRoutes from "./routes/adminAnalytics.js";
import sellerAnalyticsRoutes from "./routes/sellerAnalytics.js";
import storesRoutes from "./routes/stores.js";
import { storeDesignRouters } from "./routes/storeDesigns.js";
import storePwaAppRoutes from "./routes/storePwaApp.js";
import adminStoresRoutes from "./routes/adminStores.js";
import auctionRoutes from "./routes/auctions.js";
import adminAuctionRoutes from "./routes/adminAuctions.js";
import Auction from "./models/Auction.js";
import { startAuctionLifecycle } from "./services/auctionLifecycle.js";
import { isPublicationEligible } from "./services/auctionPublicationEligibility.js";
import {
  activateScheduledAdministrativeCampaigns,
  expireAdministrativeCampaigns
} from "./services/adminCampaignLifecycle.js";
import {
  expireAdministrativeCampaignSequenceEnrollments,
  processPendingAdministrativeCampaignSequenceTriggers
} from "./services/adminCampaignSequences.js";
import brokerageRoutes from "./routes/brokerage.js";
import referralRoutes from "./routes/referrals.js";
import adminReferralRoutes from "./routes/adminReferrals.js";
import publicReferralRoutes from "./routes/publicReferral.js";
import ReferralEngine from "./engines/ReferralEngine.js";
import User from "./models/User.js";
import Conversation from "./models/Conversation.js";
import Chat from "./models/Chat.js";
import Ad from "./models/Ad.js";
import Order from "./models/Order.js";
import Dispute from "./models/Dispute.js";
import Notification from "./models/Notification.js";
import StoreSubscription from "./models/StoreSubscription.js";
import StoreProfile from "./models/StoreProfile.js";
import { releaseBalance, withFinancialTransaction } from "./services/walletService.js";
import { createNotification } from "./services/notificationService.js";
import http from "http";
import { Server } from "socket.io";
import * as Sentry from "@sentry/node";
import logger from "./lib/logger.js";
import swaggerJsdoc from "swagger-jsdoc";
import swaggerUi from "swagger-ui-express";
import { verifyEmailAccounts } from "./utils/emailSender.js";
import expireWelcomePromotions from "./scripts/expireWelcomePromotions.js";
import { getBackendBaseUrl } from "./utils/siteUrl.js";
import {
  DEFAULT_SITE_BASE_URL,
  generateRobotsTxt,
  resolveMinimumPublicAdsForSubcategory
} from "../../shared/seoRules.mjs";
import { isAuthSessionActive, isLegacyAccessTokenActive } from "./services/authSessions.js";
import {
  createSocketHandshakeAuth,
  getAuthenticatedSocketUserId,
  getSocketAccessToken,
  isChatParticipant,
  isConversationParticipant,
  syncSocketAdminRoom
} from "./utils/socketAuthorization.js";
import { createDynamicAdResource } from "./services/dynamicAdRenderer.js";
import { createDynamicCategoryResource } from "./services/dynamicCategoryRenderer.js";
import { createDynamicStoreResource } from "./services/dynamicStoreRenderer.js";
import { createDynamicAuctionResource } from "./services/dynamicAuctionRenderer.js";
import { createDynamicSeoRenderer } from "./services/dynamicSeoRenderer.js";
import {
  createDynamicSitemapService,
  resolveSitemapCacheTtlMs
} from "./services/dynamicSitemap.js";
import {
  seoRenderCache,
  seoWorkLimiter
} from "./services/seoCache.js";

const sitemapCacheTtlMs = resolveSitemapCacheTtlMs(
  process.env.SEO_SITEMAP_CACHE_TTL_MS
);

try {
  await connectLocal();
  logger.info({ event: "db_connected" });
} catch (error) {
  console.error("Critical: MongoDB connection failed; refusing to start the HTTP server.", {
    name: error.name,
    code: error.code || null
  });
  process.exit(1);
}

export const app = express();
app.set("trust proxy", 1);
const minimumPublicAdsForSubcategory = resolveMinimumPublicAdsForSubcategory(
  process.env.SEO_MIN_PUBLIC_ADS_FOR_SUBCATEGORY
);

app.use((req, res, next) => {
  const incoming = req.get("X-Request-Id");
  req.id = /^[A-Za-z0-9._-]{1,128}$/.test(incoming ?? "") ? incoming : randomUUID();
  res.set("X-Request-Id", req.id);
  next();
});
app.use(requestIp.mw());
app.use((req, _res, next) => {
  const requestPath = req.path;
  if (
    requestPath.startsWith("/api/message-attachments/") ||
    /^\/api\/conversations\/[^/]+\/messages$/.test(requestPath) ||
    /^\/api\/support\/(?:my\/messages|conversations\/[^/]+\/messages|admin\/[^/]+\/messages)$/.test(requestPath)
  ) {
    req.privateMessageAttachmentRequest = true;
  }
  next();
});

app.use(compression());
app.use(cookieParser());
app.use("/api/auth/native", nativeAuthRoutes);
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

app.use(cors(corsOptions));
app.options("*", cors(corsOptions)); // Handle preflight globally

// Global Security Middleware
app.use(securityHeaders);
app.use("/api", botDetection);
app.use("/api", csrfProtection);

app.get("/api/csrf-token", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ csrfToken: req.csrfToken });
});
app.get("/api/version", (req, res) => {
  res.json({ version: "1.0.1", patch_fix: true, timestamp: new Date().toISOString() });
});

// Swagger Configuration
const swaggerOptions = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "Suqaq API Documentation",
      version: "1.0.0",
      description: "API Documentation for Suqaq Marketplace Platform",
      contact: {
        name: "Suqaq Support",
      },
    },
    servers: [
      {
        url: getBackendBaseUrl(),
        description: "Development Server",
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
        },
      },
    },
    security: [
      {
        bearerAuth: [],
      },
    ],
  },
  apis: ["./src/routes/*.js"], // Path to the API docs
};

const swaggerSpec = swaggerJsdoc(swaggerOptions);
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

if (process.env.SENTRY_DSN) {
  Sentry.init({ dsn: process.env.SENTRY_DSN, tracesSampleRate: 0.1 });
  app.use(Sentry.Handlers.requestHandler());
}
const BACKEND_URL = getBackendBaseUrl();
const WS_URL = BACKEND_URL.replace(/^http/, "ws");

// تمت إزالة helmet المكرر هنا لأنه يتم تطبيقه في securityHeaders بالأعلى مع إعدادات CSP المتقدمة

// Security Middlewares
app.use(mongoSanitize()); // Prevent NoSQL Injection
app.use(xss()); // Prevent Basic XSS
app.use(hpp()); // Prevent Parameter Pollution

app.use(
  rateLimit({
    windowMs: 60_000,
    max: 240,
    skip: (req) => {
        if (req.method === "OPTIONS") return true;
        const p = (req.originalUrl || req.path || "").toLowerCase();
        // Allow high-frequency GETs
        if (req.method === "GET" && /\/api\/(bank-accounts|plans|categories|governorates|cities|tags|ads|notifications|admin-messages|admin\/settings|admin|conversations)/.test(p)) {
          return true;
        }
        return false;
      }
  })
);
app.use(morgan("dev", {
  skip: (req) => req.privateMessageAttachmentRequest === true
}));

const uploadDir = path.resolve(__dirname, "..", "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

function buildGenericErrorSvg(message, subtitle = "") {
  const safeMsg = String(message).replace(/[<>&"']/g, "");
  const safeSub = String(subtitle).replace(/[<>&"']/g, "");
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid meet">
  <defs>
    <linearGradient id="bgG" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:#fef2f2;stop-opacity:1" />
      <stop offset="100%" style="stop-color:#fee2e2;stop-opacity:1" />
    </linearGradient>
  </defs>
  <rect width="800" height="600" fill="url(#bgG)"/>
  <circle cx="400" cy="230" r="90" fill="#fecaca" stroke="#ef4444" stroke-width="3"/>
  <text x="400" y="265" font-family="Arial, sans-serif" font-size="110" font-weight="bold" fill="#dc2626" text-anchor="middle">!</text>
  <text x="400" y="390" font-family="Arial, sans-serif" font-size="36" font-weight="bold" fill="#991b1b" text-anchor="middle">${safeMsg}</text>
  ${safeSub ? `<text x="400" y="440" font-family="Arial, sans-serif" font-size="22" fill="#7f1d1d" text-anchor="middle">${safeSub}</text>` : ""}
  <text x="400" y="520" font-family="Arial, sans-serif" font-size="16" fill="#6b7280" text-anchor="middle">منصة سوق • Suqaq Platform</text>
</svg>`;
}

function middlewareWantsBrowser(req) {
  const accept = (req.headers.accept || "").toLowerCase();
  return accept.includes("text/html") || accept.includes("image/") || accept.includes("*/*");
}

app.use("/uploads", filesRoutes);
app.use("/uploads", storeDesignRouters.files);
app.use("/uploads", legacyMessageAttachmentGuard);
app.use("/", publicReferralRoutes);

// Fallback for non-sensitive files: serve public uploads + placeholders for missing images
app.use("/uploads", async (req, res, next) => {
  const filePath = path.join(uploadDir, req.path);
  const requestedName = path.basename(req.path);
  const variantMatch = requestedName.match(/^(.*)\.(thumb|med)\.webp$/i);
  if (!fs.existsSync(filePath) && variantMatch) {
    if (variantMatch[2].toLowerCase() === "thumb") {
      const placeholderPath = path.join(uploadDir, "placeholder.svg");
      if (fs.existsSync(placeholderPath)) {
        return res.sendFile(placeholderPath);
      }
      return res.status(404).json({ error: "Thumbnail not found" });
    }
    const baseName = variantMatch[1];
    const sourcePath = [".webp", ".jpg", ".jpeg", ".png"]
      .map(extension => path.join(uploadDir, `${baseName}${extension}`))
      .find(candidate => fs.existsSync(candidate));
    if (sourcePath) {
      return res.sendFile(sourcePath);
    }
  }
  const legacyAvatarPath = req.path.startsWith("/avatars/")
    ? path.join(uploadDir, req.path.replace(/^\/avatars\//, ""))
    : null;
  if (!fs.existsSync(filePath) && legacyAvatarPath && fs.existsSync(legacyAvatarPath)) {
    return res.sendFile(legacyAvatarPath);
  }
  if (!fs.existsSync(filePath)) {
    const isCategory = req.path.includes("categories") || req.path.includes("category-");
    if (isCategory && fs.existsSync(path.join(uploadDir, "category-placeholder.svg"))) {
      return res.sendFile(path.join(uploadDir, "category-placeholder.svg"));
    }
    if (fs.existsSync(path.join(uploadDir, "placeholder.svg"))) {
      return res.sendFile(path.join(uploadDir, "placeholder.svg"));
    }
    if (middlewareWantsBrowser(req)) {
      res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
      return res.status(404).send(buildGenericErrorSvg("الصورة غير متوفرة", "لم نتمكن من العثور على الملف المطلوب"));
    }
    return res.status(404).json({ error: "File not found" });
  }
  next();
});

app.use("/uploads", publicUploads, express.static(uploadDir, { etag: true, maxAge: "30d", immutable: true, cacheControl: true }));

app.get("/api/health", async (req, res) => {
  try {
    await connectLocal();
    await mongoose.connection.db.admin().command({ ping: 1 });
    res.json({ message: "Database Connected" });
  } catch {
    res.status(503).json({ error: "DB connection failed" });
  }
});
app.get("/api/health/liveness", (req, res) => {
  res.json({ ok: true, ts: new Date().toISOString() });
});
app.get("/api/health/readiness", async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
      return res.status(503).json({ ok: false });
    }
    await mongoose.connection.db.admin().command({ ping: 1 });
    res.json({ ok: true });
  } catch {
    res.status(503).json({ ok: false });
  }
});

let invalidateDynamicSitemapCache = () => {};
app.use((req, res, next) => {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return next();
  res.once("finish", () => {
    if (res.statusCode < 200 || res.statusCode >= 300) return;
    const publicSeoMutation = /^(?:\/api\/(?:ads|admin\/ads|categories|stores|admin\/stores|auctions|admin\/auctions))(?:\/|$)/.test(req.path);
    if (publicSeoMutation) {
      seoRenderCache.invalidate();
      invalidateDynamicSitemapCache();
    }
  });
  return next();
});

app.use("/api/auth", authRoutes);
app.use("/api/message-attachments", privateMessageAttachmentsRouter);
app.use("/api/admin/settings", adminSettingsRoutes);
app.use("/api/admin/campaigns", adminCampaignRoutes);
app.use("/api/admin/campaign-push", adminCampaignPushRoutes);
app.use("/api/admin/campaign-media", adminCampaignMediaRoutes);
app.use("/api/admin/campaign-templates", adminCampaignTemplateRoutes);
app.use("/api/campaigns", campaignRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/admin/stores", adminStoresRoutes);
app.use("/api/auctions", auctionRoutes);
app.use("/api/admin/auctions", adminAuctionRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/email", emailRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/store-commerce", storeCommerceRoutes);
app.use("/api/wallets", walletRoutes);
app.use("/api/wallet-services", walletServiceRoutes);
app.use("/api/draft-actions", draftActionRoutes);
app.use("/api/admin/escrow", adminEscrowRoutes);
app.use("/api/admin/analytics", adminAnalyticsRoutes);
app.use("/api/seller/analytics", sellerAnalyticsRoutes);
app.use("/api/chats", chatRoutes);
app.use("/api/comments", commentAdminRoutes);
app.use("/api/plans", planRoutes);
app.use("/api/stores", storesRoutes);
app.use("/api/store-designs", storeDesignRouters.owner);
app.use("/api/purchase-requests", purchaseRoutes);
app.use("/api/bank-accounts", bankAccountRoutes);
app.use("/api/user-bank-accounts", userBankAccountRoutes);
app.use("/api/admin/plans", adminPlansRoutes);
app.use("/api/admin-messages", adminMessagesRoutes);
app.use("/api/verification-requests", verificationRequestsRoutes);
app.use("/api/phone-verification", phoneVerificationRoutes);
app.use("/api/attributes", attributesRoutes);
app.use("/api/ads", adsRoutes);
app.use("/api/quote-requests", quoteRequestsRoutes);
app.use("/api/bookings", bookingsRoutes);
app.use("/api/admin/ads", adminAdsRoutes);
app.use("/api/conversations", conversationsRoutes);
app.use("/api/notifications", notificationsRoutes);
app.use("/api/blocks", blocksRoutes);
app.use("/api/favorites", favoritesRoutes);
app.use("/api/follows", followsRoutes);
app.use("/api/governorates", governorateRoutes);
app.use("/api/cities", cityRoutes);

app.use("/api/sellers", sellersRoutes);
app.use("/api/tags", tagRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/category-attributes", categoryAttributeRoutes);
app.use("/api/commissions", commissionsRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/platform-reviews", platformReviewRoutes);
app.use("/api/support", supportRoutes);
app.use("/api/brokerage", brokerageRoutes);
app.use("/api/referrals", referralRoutes);
app.use("/api/admin/referrals", adminReferralRoutes);

app.use(createDynamicSeoRenderer({
  resources: [
    createDynamicAdResource(),
    createDynamicCategoryResource({
      minimumPublicAds: minimumPublicAdsForSubcategory
    }),
    createDynamicStoreResource(),
    createDynamicAuctionResource()
  ],
  siteBaseUrl: DEFAULT_SITE_BASE_URL,
  apiOrigin: getBackendBaseUrl(),
  cache: seoRenderCache,
  workLimiter: seoWorkLimiter
}));
app.use("/store", storePwaAppRoutes);

// Global Error Handler
app.use((err, req, res, next) => {
  console.error("GLOBAL ERROR:", err);
  const status = err.status || (err.name === 'ValidationError' ? 400 : 500);
  res.status(status).json({
    error: status === 500 ? "Internal Server Error" : "Validation Error",
    message: err.message,
    stack: process.env.NODE_ENV === "development" ? err.stack : undefined
  });
});

app.get("/robots.txt", (req, res) => {
  res.setHeader("Cache-Control", "public, max-age=300");
  res.type("text/plain").send(generateRobotsTxt(DEFAULT_SITE_BASE_URL));
});

const dynamicSitemapService = createDynamicSitemapService({
  siteBaseUrl: DEFAULT_SITE_BASE_URL,
  minimumPublicAdsForSubcategory,
  cacheTtlMs: sitemapCacheTtlMs,
  workLimiter: seoWorkLimiter,
  logger
});
invalidateDynamicSitemapCache = () => dynamicSitemapService.invalidate();
app.use(dynamicSitemapService.middleware);

// Notification Retention Policy: Delete notifications older than 30 days every 24 hours
setInterval(async () => {
  try {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const result = await Notification.deleteMany({ createdAt: { $lt: thirtyDaysAgo } });
    if (result.deletedCount > 0) {
      logger.info({ event: "notifications_cleanup", deletedCount: result.deletedCount });
    }
  } catch (err) {
    logger.error({ event: "notifications_cleanup_failed", error: err.message });
  }
}, 24 * 60 * 60 * 1000);

setInterval(async () => {
  try {
    await ReferralEngine.processDueCommissions();
  } catch (err) {
    logger.error({ event: "referral_commission_processing_failed", error: err.message });
  }
}, 60 * 60 * 1000);

const port = process.env.PORT || 5000;
const host = process.env.HOST;
const server = http.createServer(app);

if (process.env.NODE_ENV === "production") {
  verifyEmailAccounts().catch((err) => {
    console.error("[EMAIL SYSTEM] Startup verification failed:", err.message);
  });
} else {
  console.info("[EMAIL SYSTEM] Startup account verification skipped outside production.");
}

const io = new Server(server, {
  cors: corsOptions,
  allowRequest: socketAllowRequest
});

io.use(createSocketHandshakeAuth(
  jwtConfigBootstrap.verifyAccessToken,
  async (sessionId, userId, accessToken, payload) => {
    if (payload.appType === "native") {
      const user = await User.findById(userId).select("isDisabled isDeleted mustResetPassword temporaryPassword").lean();
      if (!user || user.isDisabled || user.isDeleted || user.mustResetPassword || user.temporaryPassword) return false;
    }
    if (sessionId) return isAuthSessionActive(sessionId, userId);
    const user = await User.findById(userId).select("isDisabled isDeleted legacyAccessTokensRevokedAt").lean();
    if (!user || user.isDisabled || user.isDeleted) return false;
    const revokedAt = user.legacyAccessTokensRevokedAt
      ? new Date(user.legacyAccessTokensRevokedAt).getTime()
      : 0;
    return !(revokedAt && payload.iat * 1000 <= revokedAt)
      && isLegacyAccessTokenActive(accessToken, userId);
  },
  (socket) => {
    const headers = socket.handshake.headers;
    if (headers.origin !== "https://souqak-yem.com" || headers["x-souqak-native-socket"] !== "1" ||
        ["cookie", "sec-fetch-site", "x-souqak-store-pwa-id"].some((name) => headers[name] !== undefined)) return false;
    if (process.env.NODE_ENV !== "production" || socket.request.socket.encrypted) return true;
    const localProxy = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(socket.request.socket.remoteAddress);
    return localProxy && headers["x-forwarded-proto"] === "https";
  }
));

io.on("connection", (socket) => {
  socket.userId = socket.data.authenticatedUserId;
  socket.join(`user:${socket.userId}`);
  if (socket.data.authenticatedSessionId) {
    socket.join(`session:${socket.data.authenticatedSessionId}`);
  }
  if (socket.data.authenticatedAccessTokenHash) {
    socket.join(`access:${socket.data.authenticatedAccessTokenHash}`);
  }
  if (socket.data.nativeAccessExpiresAt) {
    const expiry = setTimeout(() => socket.disconnect(true), Math.max(0, socket.data.nativeAccessExpiresAt - Date.now()));
    socket.once("disconnect", () => clearTimeout(expiry));
    return;
  }
  socket.on("join", async ({ chatId } = {}) => {
    try {
      if (await isChatParticipant(Chat, socket.userId, chatId)) {
        for (const room of socket.rooms) {
          if (room.startsWith("chat:")) socket.leave(room);
        }
        socket.join(`chat:${chatId}`);
      }
    } catch (error) {
      logger.warn({
        event: "socket_product_chat_room_join_failed",
        message: error.message
      });
    }
  });
  socket.on("join_user", async (payload = {}) => {
    const userId = payload?.userId;
    const accessToken = socket.handshake.auth?.token
      || getSocketAccessToken(socket.handshake.headers.cookie);
    if (!accessToken) return;

    try {
      const authenticatedUserId = getAuthenticatedSocketUserId(
        accessToken,
        userId,
        jwtConfigBootstrap.verifyAccessToken
      );
      if (!authenticatedUserId || (socket.userId && socket.userId !== authenticatedUserId)) return;

      const user = await User.findById(authenticatedUserId)
        .select("role isDisabled isDeleted")
        .lean();
      if (!user || user.isDisabled || user.isDeleted) return;

      socket.join(`user:${authenticatedUserId}`);
      socket.userId = authenticatedUserId;
      syncSocketAdminRoom(socket, user);

      const now = new Date();
      await User.findByIdAndUpdate(authenticatedUserId, { isOnline: true, socketId: socket.id, lastSeen: now });
      socket.broadcast.emit("user:status", { userId: authenticatedUserId, isOnline: true, lastSeen: now });
      socket.emit("socket:authenticated");
    } catch (error) {
      logger.warn({
        event: "socket_user_room_join_failed",
        userId: String(userId || ""),
        message: error.message
      });
    }
  });
  socket.on("join_conversation", async ({ conversationId } = {}) => {
    try {
      if (await isConversationParticipant(Conversation, socket.userId, conversationId)) {
        socket.join(`conv:${conversationId}`);
      }
    } catch (error) {
      logger.warn({
        event: "socket_conversation_room_join_failed",
        message: error.message
      });
    }
  });
  socket.on("join_auction", async ({ auctionId } = {}) => {
    if (!mongoose.isValidObjectId(auctionId)) return;
    try {
      const auction = await Auction.findOne({
        _id: auctionId,
        reviewStatus: "approved",
        status: { $in: ["scheduled", "live", "ended"] }
      })
        .lean();
      if (auction && await isPublicationEligible(auction)) {
        socket.join(`auction:${auction._id}`);
      }
    } catch (error) {
      logger.warn({
        event: "auction_socket_join_failed",
        auctionId: String(auctionId),
        message: error.message
      });
    }
  });
  socket.on("conversation:typing", async ({ conversationId } = {}) => {
    try {
      if (await isConversationParticipant(Conversation, socket.userId, conversationId)) {
        socket.to(`conv:${conversationId}`).emit("conversation:typing", {
          conversationId,
          from: socket.userId
        });
      }
    } catch (error) {
      logger.warn({
        event: "socket_conversation_typing_failed",
        message: error.message
      });
    }
  });
  socket.on("message:delivered", async ({ messageId, conversationId } = {}) => {
    try {
      if (!await isConversationParticipant(Conversation, socket.userId, conversationId)) return;
      const msg = await ConversationMessage.findOneAndUpdate(
        {
          _id: messageId,
          conversationId,
          senderId: { $ne: socket.userId },
          status: "sent"
        },
        { $set: { status: "delivered" } },
        { new: true }
      );
      if (msg) {
        io.to(`user:${msg.senderId}`).emit("message:status_update", {
          messageId: String(msg._id),
          conversationId: String(msg.conversationId),
          status: "delivered"
        });
      }
    } catch (error) {
      logger.warn({
        event: "socket_message_delivery_update_failed",
        message: error.message
      });
    }
  });
  socket.on("disconnect", async () => {
    if (socket.userId) {
      try {
        const now = new Date();
        // Atomically update user to offline, but only if the disconnecting socket is the one on record.
        // This prevents a race condition where a quick reconnect is incorrectly marked as offline.
        const updatedUser = await User.findOneAndUpdate(
          { _id: socket.userId, socketId: socket.id },
          { $set: { isOnline: false, lastSeen: now } }
        );

        // If a user was found and updated, broadcast the offline status.
        // If `updatedUser` is null, another socket has already connected, so we do nothing.
        if (updatedUser) {
          socket.broadcast.emit("user:status", { userId: socket.userId, isOnline: false, lastSeen: now });
        }
      } catch {}
    }
  });
});
app.set("io", io);
startAuctionLifecycle(app);
server.listen({ port, ...(host ? { host } : {}) }, () => { console.log("Server listening on port", port); });
server.on("listening", () => logger.info({ event: "server_listening", port }));
server.on("listening", startAdministrativeCampaignPushWorker);
server.once("listening", startNativePushReceiptWorker);

setInterval(async () => {
  try {
    const now = new Date();
    
    // Auto-approve scheduled ads
    const toApprove = await Ad.find({ status: "pending", scheduledPublishAt: { $lte: now } }).lean();
    if (toApprove.length > 0) {
      const ids = toApprove.map(a => a._id);
      await Ad.updateMany({ _id: { $in: ids } }, { $set: {
        status: "approved",
        publishedAt: now,
        expiresAt: new Date(now.getTime() + 40 * 24 * 60 * 60 * 1000),
        scheduledPublishAt: null
      } });
      seoRenderCache.invalidate();
      invalidateDynamicSitemapCache();
      
      for (const a of toApprove) {
        try {
          await createNotification(app, {
            userId: a.userId,
            type: "ad_status",
            title: "تم نشر إعلانك",
            body: `تمت الموافقة على إعلانك ونشره بنجاح: ${a.title}`,
            data: { adId: a._id, status: "approved" }
          });
        } catch {}
      }
    }

    // Existing checks below (some can run less frequently, but every minute is fine for now)
    
    // Expire verification
    await User.updateMany(
      getExpiredVerificationFilter(now),
      { $set: expiredVerificationFields }
    );
    // Unfeature expired
    await Ad.updateMany(
      { 
        featured: true, 
        $or: [
          { featuredUntil: { $lte: now } },
          { featuredExpiresAt: { $lte: now } }
        ]
      },
      { $set: { featured: false, featuredUntil: null, featuredExpiresAt: null } }
    );
    // Backfill publishedAt/expiresAt for legacy approved ads
    const legacy = await Ad.find({ status: "approved", $or: [
      { publishedAt: { $exists: false } },
      { publishedAt: null },
      { expiresAt: { $exists: false } },
      { expiresAt: null }
    ] })
      .select("_id createdAt")
      .lean();
    if (legacy.length > 0) {
      const bulk = legacy.map((a) => ({
        updateOne: {
          filter: { _id: a._id },
          update: {
            $set: {
              publishedAt: a.createdAt || now,
              expiresAt: new Date(((a.createdAt || now).getTime ? (a.createdAt || now).getTime() : new Date(a.createdAt || now).getTime()) + 40 * 24 * 60 * 60 * 1000),
              expireReminderSent: false
            }
          }
        }
      }));
      if (bulk.length > 0) await Ad.bulkWrite(bulk);
    }
    // Mark ads as expired
    const toExpire = await Ad.find({ status: "approved", expiresAt: { $lte: now } }).lean();
    if (toExpire.length > 0) {
      const ids = toExpire.map((a) => a._id);
      await Ad.updateMany({ _id: { $in: ids } }, { $set: { status: "expired", featured: false } });
      seoRenderCache.invalidate();
      invalidateDynamicSitemapCache();
      for (const a of toExpire) {
        try {
          await createNotification(app, {
            userId: a.userId,
            type: "ad_status",
            title: "انتهى إعلانك",
            body: `انتهت صلاحية إعلان: ${a.title}`,
            data: { adId: a._id, status: "expired" }
          });
        } catch {}
      }
    }
    // Remind two days before expiry
    const inTwoDays = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    const remind = await Ad.find({ status: "approved", expiresAt: { $gt: now, $lte: inTwoDays }, expireReminderSent: { $ne: true } }).lean();
    if (remind.length > 0) {
      const ids = remind.map((a) => a._id);
      await Ad.updateMany({ _id: { $in: ids } }, { $set: { expireReminderSent: true } });
      for (const a of remind) {
        try {
          await createNotification(app, {
            userId: a.userId,
            type: "ad_status",
            title: "تنبيه بانتهاء إعلانك",
            body: `سينتهي إعلانك "${a.title}" خلال 48 ساعة. هل تم بيعه؟`,
            data: { adId: a._id, action: "renew_or_sold" }
          });
        } catch {}
      }
    }

    const subscriptionsToRemind = await StoreSubscription.find({
      status: "active",
      endDate: { $gt: now, $lte: inTwoDays },
      $or: [{ expiryReminderSentAt: null }, { expiryReminderSentAt: { $exists: false } }]
    }).select("_id userId storeId endDate").lean();
    for (const subscription of subscriptionsToRemind) {
      const claimed = await StoreSubscription.findOneAndUpdate(
        {
          _id: subscription._id,
          status: "active",
          $or: [{ expiryReminderSentAt: null }, { expiryReminderSentAt: { $exists: false } }]
        },
        { $set: { expiryReminderSentAt: now } },
        { new: true }
      ).lean();
      if (!claimed) continue;
      try {
        const storeProfile = await StoreProfile.findById(subscription.storeId).select("storeType").lean();
        await createNotification(app, {
          userId: subscription.userId,
          type: "store_subscription",
          title: "تذكير بتجديد الاشتراك",
          body: "ينتهي اشتراك مشروعك خلال 48 ساعة. جدّد الاشتراك لاستمرار ظهور منتجاتك.",
          data: {
            storeId: subscription.storeId,
            subscriptionId: subscription._id,
            action: "renew",
            storeType: storeProfile?.storeType || "store"
          }
        });
      } catch (error) {
        console.error("Store subscription expiry reminder error:", error);
      }
    }

    // Auto-confirm orders after 7 days of shipping if not confirmed by buyer
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const ordersToConfirm = await Order.find({
      orderType: { $ne: "store" },
      storeProfileId: null,
      status: "SHIPPED",
      "shippingDetails.shippedAt": { $lte: sevenDaysAgo }
    });

    for (const order of ordersToConfirm) {
      try {
        // التحقق من وجود نزاع مفتوح مرتبط بالطلب
        const openDispute = await Dispute.findOne({
          order: order._id,
          status: "OPEN"
        });

        if (openDispute) {
          logger.info({ event: "auto_confirm_skipped_dispute", orderId: order._id });
          continue;
        }

        const settledOrder = await withFinancialTransaction(async (session) => {
          const claimedOrder = await Order.findOneAndUpdate(
            {
              _id: order._id,
              orderType: { $ne: "store" },
              storeProfileId: null,
              status: "SHIPPED",
              "shippingDetails.shippedAt": { $lte: sevenDaysAgo }
            },
            {
              $set: {
                status: "DELIVERED",
                notes: (order.notes || "") + "\nتم التأكيد تلقائياً من النظام بعد مرور 7 أيام على الشحن."
              }
            },
            { new: true, session }
          );
          if (!claimedOrder) return null;

          const amountToRelease = Number(claimedOrder.sellerAmount) || 0;
          if (amountToRelease > 0) {
            await releaseBalance(claimedOrder.seller, amountToRelease, claimedOrder._id, claimedOrder.currency, "PRODUCT", { session });
          }
          if (claimedOrder.shippingFee > 0 && claimedOrder.shippingPayer === "buyer") {
            await releaseBalance(
              claimedOrder.seller,
              claimedOrder.shippingFee,
              claimedOrder._id,
              claimedOrder.shippingCurrency,
              "SHIPPING",
              { session }
            );
          }
          return claimedOrder;
        });
        if (!settledOrder) continue;

        try {
          await ReferralEngine.createSafePurchaseCommission(settledOrder);
        } catch (commissionErr) {
          logger.error({ event: "safe_purchase_referral_commission_error", orderId: settledOrder._id, message: commissionErr.message });
        }

        // Notification to seller
        await createNotification(app, {
          userId: settledOrder.seller,
          title: "تم استلام الطلب (تلقائياً)",
          body: `تم تأكيد استلام الطلب #${settledOrder._id} تلقائياً بعد مرور 7 أيام. تم نقل الرصيد لمحفظتك.`,
          type: "order",
          data: { orderId: settledOrder._id }
        });
        
        // Notification to buyer
        await createNotification(app, {
          userId: settledOrder.buyer,
          title: "اكتمال الطلب تلقائياً",
          body: `تم إغلاق الطلب #${settledOrder._id} وتأكيد الاستلام تلقائياً لعدم وجود شكاوى خلال 7 أيام من الشحن.`,
          type: "order",
          data: { orderId: settledOrder._id }
        });
      } catch (err) {
        logger.error({ event: "auto_confirm_order_error", orderId: order._id, message: err.message });
      }
    }

    // Expire Welcome Promotions
    try {
      await expireWelcomePromotions();
    } catch (err) {
      logger.error({ event: "expire_welcome_promotions_error", message: err.message });
    }

    // Cancel orders that remain unpaid twelve hours after entering the payment stage.
    const twelveHoursAgo = new Date(Date.now() - 12 * 60 * 60 * 1000);
    const unpaidOrders = await Order.find({
      status: "AWAITING_PAYMENT",
      updatedAt: { $lte: twelveHoursAgo }
    });
    for (const order of unpaidOrders) {
      try {
        order.status = "CANCELLED";
        order.notes = (order.notes || "") + " [إلغاء تلقائي لعدم الدفع خلال المهلة]";
        await order.save();
        await createNotification(app, {
          userId: order.buyer,
          title: "تم إلغاء الطلب",
          body: "تم إلغاء طلبك تلقائياً لعدم إتمام الدفع خلال 12 ساعة.",
          type: "order",
          data: { orderId: order._id }
        });
        await createNotification(app, {
          userId: order.seller,
          title: "تم إلغاء طلب شراء",
          body: "تم إلغاء الطلب تلقائياً لأن المشتري لم يدفع خلال 12 ساعة.",
          type: "order",
          data: { orderId: order._id }
        });
      } catch (err) {
        logger.error({ event: "auto_cancel_order_error", orderId: order._id, message: err.message });
      }
    }

    // Mark unpaid commissions overdue after ten days.
    const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    await Commission.updateMany(
      { status: "unpaid", soldAt: { $lt: tenDaysAgo } },
      { $set: { status: "overdue" } }
    );

    // Keep campaign state consistent with its expiry date.
    await BrokerageCampaign.updateMany(
      { state: "ACTIVE", expiresAt: { $lte: now } },
      { $set: { state: "EXPIRED" } }
    );

    await expireAdministrativeCampaigns({ now });
    await activateScheduledAdministrativeCampaigns({ now });
    await processPendingAdministrativeCampaignSequenceTriggers({ limit: 100 });
    await expireAdministrativeCampaignSequenceEnrollments({ now, limit: 1_000 });
  } catch (e) { logger.error({ event: "cron_error", message: e.message }); if (process.env.SENTRY_DSN) Sentry.captureException(e); }
}, 60 * 1000);

app.use((err, req, res, next) => {
  const isProduction = process.env.NODE_ENV === "production";
  
  logger.error({ 
    event: "unhandled_error", 
    route: req.originalUrl, 
    method: req.method, 
    message: err.message,
    stack: isProduction ? undefined : err.stack,
    ip: req.clientIp || req.ip,
    requestId: req.id
  });

  if (process.env.SENTRY_DSN) Sentry.captureException(err);

  // Generic error message in production, detailed in development
  res.status(err.status || 500).json({ 
    error: isProduction ? "حدث خطأ غير متوقع في الخادم. يرجى المحاولة لاحقاً." : err.message 
  });
});
