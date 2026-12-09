import { Router } from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import User from "../models/User.js";
import { resolveInlineFileHeaders } from "../utils/filePreview.js";
import Order from "../models/Order.js";
import VerificationRequest from "../models/VerificationRequest.js";
import Withdrawal from "../models/Withdrawal.js";
import PurchaseRequest from "../models/PurchaseRequest.js";
import Commission from "../models/Commission.js";
import ConversationMessage from "../models/ConversationMessage.js";
import SupportMessage from "../models/SupportMessage.js";
import {
  createPublicMessageAttachmentGuard,
  getMessageAttachmentLookupNames
} from "../services/privateMessageAttachments.js";
import { verifyAccessToken } from "../config/jwt.js";
import WalletServiceOrder from "../models/WalletServiceOrder.js";
import { hasAdminPermission } from "../config/adminPermissions.js";
import { isSafePrivateFilename } from "../lib/safePrivateFilename.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadDir = path.resolve(__dirname, "..", "..", "uploads");

const router = Router();
const privateAttachmentCache = new Map();
const PRIVATE_ATTACHMENT_CACHE_TTL_MS = 60_000;
const MAX_PRIVATE_ATTACHMENT_CACHE_ENTRIES = 20_000;

async function isPrivateMessageAttachment(filename) {
  const cached = privateAttachmentCache.get(filename);
  if (cached && cached.expiresAt > Date.now()) return true;
  if (cached) privateAttachmentCache.delete(filename);

  const lookupNames = getMessageAttachmentLookupNames(filename);
  const attachmentReferences = [...lookupNames, ...lookupNames.map((name) => `private/${name}`)];
  const [conversationMessage, supportMessage] = await Promise.all([
    ConversationMessage.exists({ images: { $in: attachmentReferences } }),
    SupportMessage.exists({ images: { $in: attachmentReferences } })
  ]);
  const isPrivate = Boolean(conversationMessage || supportMessage);

  if (privateAttachmentCache.size >= MAX_PRIVATE_ATTACHMENT_CACHE_ENTRIES) {
    privateAttachmentCache.delete(privateAttachmentCache.keys().next().value);
  }
  if (isPrivate) {
    privateAttachmentCache.set(filename, {
      expiresAt: Date.now() + PRIVATE_ATTACHMENT_CACHE_TTL_MS
    });
  }
  return isPrivate;
}

router.get("/:filename", createPublicMessageAttachmentGuard(isPrivateMessageAttachment));

function buildErrorSvg(message, subtitle = "") {
  const safeMsg = String(message).replace(/[<>&"']/g, "");
  const safeSub = String(subtitle).replace(/[<>&"']/g, "");
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid meet">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:#fef2f2;stop-opacity:1" />
      <stop offset="100%" style="stop-color:#fee2e2;stop-opacity:1" />
    </linearGradient>
  </defs>
  <rect width="800" height="600" fill="url(#bg)"/>
  <circle cx="400" cy="230" r="90" fill="#fecaca" stroke="#ef4444" stroke-width="3"/>
  <text x="400" y="265" font-family="Arial, sans-serif" font-size="110" font-weight="bold" fill="#dc2626" text-anchor="middle">!</text>
  <text x="400" y="390" font-family="Arial, sans-serif" font-size="36" font-weight="bold" fill="#991b1b" text-anchor="middle">${safeMsg}</text>
  ${safeSub ? `<text x="400" y="440" font-family="Arial, sans-serif" font-size="22" fill="#7f1d1d" text-anchor="middle">${safeSub}</text>` : ""}
  <text x="400" y="520" font-family="Arial, sans-serif" font-size="16" fill="#6b7280" text-anchor="middle">منصة سوق • Suqaq Platform</text>
</svg>`;
}

function wantsHtmlOrImage(req) {
  const accept = (req.headers.accept || "").toLowerCase();
  return accept.includes("text/html") || accept.includes("image/") || accept.includes("*/*");
}

function sendErrorResponse(req, res, status, jsonMessage, svgMessage, svgSubtitle = "") {
  if (wantsHtmlOrImage(req)) {
    res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    return res.status(status).send(buildErrorSvg(svgMessage, svgSubtitle));
  }
  return res.status(status).json({ error: jsonMessage });
}

async function optionalAuthFileAccess(req, res, next) {
  const candidates = [];

  if (req.headers.authorization?.startsWith("Bearer ")) {
    candidates.push({
      source: "header",
      token: req.headers.authorization.slice(7).trim(),
    });
  }

  if (req.cookies?.token) {
    candidates.push({
      source: "cookie",
      token: req.cookies.token,
    });
  }

  if (req.cookies?.accessToken && !req.cookies?.token) {
    candidates.push({
      source: "cookie-accessToken",
      token: req.cookies.accessToken,
    });
  }

  if (candidates.length === 0) {
    return next();
  }

  let authenticated = false;

  for (const candidate of candidates) {
    try {
      const payload = verifyAccessToken(candidate.token);
      const uid = payload.userId || payload.id;
      if (!uid) {
        continue;
      }
      const user = await User.findById(uid).lean();
      if (user && !user.isDisabled && !user.isDeleted) {
        req.user = {
          id: user._id.toString(),
          role: user.role,
          name: user.name,
          phone: user.phone,
          identityStatus: user.identityStatus,
          isVerifiedSeller: !!user.isVerifiedSeller
        };
        authenticated = true;
        break;
      } else if (!user) {
        continue;
      } else {
        continue;
      }
    } catch {
      continue;
    }
  }

  next();
}

router.get(
  "/:folder(ids|kyc|documents|receipts)/:filename",
  optionalAuthFileAccess,
  async (req, res) => {
    try {
      const { folder, filename } = req.params;
      if (!isSafePrivateFilename(filename)) {
        return sendErrorResponse(req, res, 400,
          "Invalid file name",
          "طلب غير صالح",
          "اسم الملف غير صالح"
        );
      }
      const userId = req.user?.id;
      const isAdmin = req.user?.role === "admin";
      const canManageWalletServices = req.user?.role === "supervisor"
        && hasAdminPermission(req.user, "finance_hub");

      const sensitiveFolders = ["ids", "kyc", "documents", "receipts"];
      if (!sensitiveFolders.includes(folder)) {
        return sendErrorResponse(req, res, 400,
          "Not a sensitive folder",
          "طلب غير صالح",
          "المجلد المطلوب غير مدعوم"
        );
      }

      const filePath = path.join(req.app?.get?.("uploadsDirectory") || uploadDir, folder, filename);

      let isAuthorized = isAdmin;

      if (!isAuthorized && userId) {
        const relativePath = `${folder}/${filename}`;

        if (folder === "ids" || folder === "kyc") {
          const verif = await VerificationRequest.findOne({
            user: userId,
            $or: [
              { idFrontImage: relativePath },
              { idBackImage: relativePath },
              { selfieImage: relativePath }
            ]
          }).lean();
          if (verif) isAuthorized = true;

          if (!isAuthorized) {
            const withdrawal = await Withdrawal.findOne({
              user: userId,
              "bankDetails.identityImage": relativePath
            }).lean();
            if (withdrawal) isAuthorized = true;
          }
        } else if (folder === "receipts") {
          const order = await Order.findOne({
            $and: [
              { $or: [{ buyer: userId }, { seller: userId }] },
              { $or: [
                { "paymentDetails.payments.receiptImage": relativePath },
                { "shippingDetails.shippingReceipt": relativePath },
                { "storePaymentDetails.receiptImage": relativePath }
              ]}
            ]
          }).lean();
          if (order) isAuthorized = true;

          if (!isAuthorized) {
            const pr = await PurchaseRequest.findOne({
              user: userId,
              paymentReceipt: relativePath
            }).lean();
            if (pr) isAuthorized = true;
          }

          if (!isAuthorized) {
            const walletServiceOrder = await WalletServiceOrder.findOne({
              $or: [
                { paymentReceipt: relativePath },
                { "previousPaymentReceipts.path": relativePath }
              ]
            }).select("user").lean();
            if (walletServiceOrder && (
              String(walletServiceOrder.user) === String(userId)
              || canManageWalletServices
            )) isAuthorized = true;
          }

          if (!isAuthorized) {
            const withdrawal = await Withdrawal.findOne({
              user: userId,
              receiptImage: relativePath
            }).lean();
            if (withdrawal) isAuthorized = true;
          }

          if (!isAuthorized) {
            const commission = await Commission.findOne({
              $and: [
                { $or: [{ sellerId: userId }, { buyerId: userId }] },
                { paymentReceipt: relativePath }
              ]
            }).lean();
            if (commission) isAuthorized = true;
          }
        } else if (folder === "documents") {
          isAuthorized = false;
        }
      }

      if (!userId && !isAdmin) {
        return sendErrorResponse(req, res, 401,
          "Unauthorized: No token provided",
          "تسجيل الدخول مطلوب",
          "يرجى تسجيل الدخول لعرض السند"
        );
      }

      if (!isAuthorized) {
        return sendErrorResponse(req, res, 403,
          "غير مصرح لك بالوصول لهذا الملف.",
          "وصول مرفوض",
          "هذا السند خاص بمستخدم آخر"
        );
      }

      if (!fs.existsSync(filePath)) {
        return sendErrorResponse(req, res, 404,
          "File not found",
          "الملف غير متوفر",
          "قد يكون السند قد تم حذفه أو الرابط غير صحيح"
        );
      }

      const { contentType, contentDisposition, filename: previewFilename } = resolveInlineFileHeaders(filePath);
      res.setHeader("Content-Type", contentType);
      res.setHeader("Content-Disposition", contentDisposition);
      res.setHeader("Cache-Control", "private, no-store, max-age=0");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("X-Frame-Options", "SAMEORIGIN");
      res.setHeader("Content-Security-Policy", "frame-ancestors 'self';");
      res.sendFile(filePath, { headers: { "Content-Disposition": contentDisposition, "X-Content-Type-Options": "nosniff" } });
    } catch (error) {
      console.error("File access failed.", { name: error.name, code: error.code || null });
      return sendErrorResponse(req, res, 500,
        "Internal server error",
        "خطأ في الخادم",
        "يرجى المحاولة مرة أخرى لاحقاً"
      );
    }
  }
);

export default router;
