import { Router } from "express";
import mongoose from "mongoose";
import auth from "../middleware/auth.js";
import User from "../models/User.js";
import Conversation from "../models/Conversation.js";
import ConversationMessage from "../models/ConversationMessage.js";
import Ad from "../models/Ad.js";
import Notification from "../models/Notification.js";
import StoreProfile from "../models/StoreProfile.js";
import { createNotification, createStoreNotification, STORE_NOTIFICATION_TYPES } from "../services/notificationService.js";
import { AD_COMMISSION_ENABLED, calculateSellerCommission } from "../config/commission.js";
import { uploadMessageImages } from "../middleware/upload.js";
import { rejectClientSuppliedAttachmentRefs } from "../middleware/messageAttachments.js";
import Block from "../models/Block.js";
import rateLimit from "../middleware/rateLimit.js";
import { requireRole } from "../middleware/roles.js";
import {
  getUploadedMessageAttachmentNames,
  getMessageAttachmentReference,
  isSafeMessageAttachmentFilename,
  resolveMessageAttachmentPath,
  sendMessageAttachment
} from "../services/privateMessageAttachments.js";

import { sendPushNotification } from "../services/pushService.js";
import {
  consolidateAdConversations,
  findOrCreateAdConversation,
  resolveCanonicalConversation
} from "../services/adConversation.js";

const router = Router();

export async function requireConversationParticipant(req, res, next) {
  try {
    const foundConversation = await Conversation.findById(req.params.id);
    const conversation = await resolveCanonicalConversation(foundConversation);
    if (!conversation) return res.status(404).json({ error: "Not found" });
    if (!conversation.participants.some((participant) => String(participant) === String(req.user.id))) {
      return res.status(403).json({ error: "Forbidden" });
    }
    req.messageConversation = conversation;
    return next();
  } catch (error) {
    return next(error);
  }
}

// =============================================
// STATIC ROUTES (MUST COME BEFORE DYNAMIC :id)
// =============================================

router.get("/unread-count", auth, async (req, res) => {
  try {
    const convs = await Conversation.find({
      participants: req.user.id,
      deletedBy: { $ne: req.user.id },
      isDeletedByAdmin: { $ne: true }
    }).select("_id").lean();

    const ids = convs.map((c) => c._id);
    if (ids.length === 0) return res.json({ count: 0 });

    const count = await ConversationMessage.countDocuments({
      conversationId: { $in: ids },
      status: { $ne: "read" },
      senderId: { $ne: req.user.id },
      deletedBy: { $ne: req.user.id },
      isDeleted: { $ne: true }
    });

    res.json({ count });
  } catch (error) {
    console.error("Error fetching unread count:", error);
    res.status(500).json({ error: "Server error" });
  }
});

export async function listConversations(req, res) {
  try {
    console.log("Fetching conversations for user:", req.user.id);
    let list = await Conversation.find({
      participants: req.user.id,
      deletedBy: { $ne: req.user.id },
      isDeletedByAdmin: { $ne: true },
      mergedInto: { $exists: false }
    })
      .populate({
        path: "adId",
        model: "Ad"
      })
      .populate("participants", "name avatar isVerifiedSeller isOnline lastSeen")
      .sort({ updatedAt: -1 })
      .lean();

    const adConversationGroups = new Map();
    for (const conversation of list) {
      const adId = conversation.adId?._id || conversation.adId;
      if (!adId || conversation.type === "DISPUTE" || conversation.participants?.length !== 2) continue;
      const participantIds = conversation.participants.map((participant) => String(participant?._id || participant)).sort();
      const key = `${adId}:${participantIds.join(":")}`;
      adConversationGroups.set(key, [...(adConversationGroups.get(key) || []), { adId, participantIds }]);
    }
    const duplicateGroups = [...adConversationGroups.values()].filter((group) => group.length > 1);
    if (duplicateGroups.length > 0) {
      await Promise.all(duplicateGroups.map(({ adId, participantIds }) =>
        consolidateAdConversations({ adId, participants: participantIds })
      ));
      list = await Conversation.find({
        participants: req.user.id,
        deletedBy: { $ne: req.user.id },
        isDeletedByAdmin: { $ne: true },
        mergedInto: { $exists: false }
      })
        .populate({ path: "adId", model: "Ad" })
        .populate("participants", "name avatar isVerifiedSeller isOnline lastSeen")
        .sort({ updatedAt: -1 })
        .lean();
    }

    console.log("Conversations found:", list.length);
    if (list.length === 0) return res.json([]);

    const convIds = list.map(c => c._id);
    const unreadCounts = await ConversationMessage.aggregate([
      {
        $match: {
          conversationId: { $in: convIds.map(id => new mongoose.Types.ObjectId(id)) },
          status: { $ne: "read" },
          senderId: { $ne: new mongoose.Types.ObjectId(req.user.id) },
          deletedBy: { $ne: new mongoose.Types.ObjectId(req.user.id) }
        }
      },
      { $group: { _id: "$conversationId", count: { $sum: 1 } } }
    ]);

    const countMap = unreadCounts.reduce((acc, curr) => {
      acc[curr._id.toString()] = curr.count;
      return acc;
    }, {});

    const counterpartIds = [];
    list.forEach(c => {
      const participants = Array.isArray(c.participants) ? c.participants : [];
      const counterpart = participants.find(p => p && String(p._id || p) !== String(req.user.id));
      if (counterpart && typeof counterpart === "object" && counterpart._id) {
      } else if (counterpart) {
        counterpartIds.push(typeof counterpart === "object" ? counterpart._id : counterpart);
      }
    });

    const missingUsers = await User.find({ _id: { $in: counterpartIds } })
      .select("name avatar isVerifiedSeller isOnline lastSeen")
      .lean();

    const userMap = new Map(missingUsers.map(u => [u._id.toString(), u]));

    const withUnread = list.map((c) => {
      try {
        const participants = Array.isArray(c.participants) ? c.participants : [];
        const counterpart = participants.find(
          (p) => p && String(p._id || p) !== String(req.user.id)
        );

        let counterpartName = "مستخدم";
        let counterpartId = null;
        let counterpartAvatar = null;
        let counterpartIsVerified = false;
        let counterpartIsOnline = false;
        let counterpartLastSeen = null;

        if (c.type === "DISPUTE" && c.title) {
          counterpartName = c.title;
        } else if (counterpart) {
          let counterpartObj = null;
          if (typeof counterpart === "object" && counterpart._id) {
            counterpartObj = counterpart;
          } else {
            const cid = typeof counterpart === "object" ? counterpart._id.toString() : counterpart.toString();
            counterpartObj = userMap.get(cid);
          }

          if (counterpartObj) {
            counterpartId = counterpartObj._id;
            counterpartName = counterpartObj.name || "مستخدم";
            counterpartAvatar = counterpartObj.avatar;
            counterpartIsVerified = !!counterpartObj.isVerifiedSeller;
            counterpartIsOnline = !!counterpartObj.isOnline;
            counterpartLastSeen = counterpartObj.lastSeen;
          }
        }

        const muted = Array.isArray(c.mutedFor) ? !!c.mutedFor.find((u) => String(u) === String(req.user.id)) : false;
        const isPinned = Array.isArray(c.pinnedBy) ? !!c.pinnedBy.find((u) => String(u) === String(req.user.id)) : false;

        return {
          ...c,
          unreadCount: countMap[c._id.toString()] || 0,
          counterpartName,
          counterpartId,
          counterpartAvatar,
          counterpartIsVerified,
          counterpartIsOnline,
          counterpartLastSeen,
          muted,
          isPinned
        };
      } catch (itemErr) {
        console.error("Error processing conversation item:", itemErr);
        return { ...c, unreadCount: 0, counterpartName: "مستخدم", counterpartId: null };
      }
    });

    const sortedList = withUnread.sort((a, b) => {
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      return new Date(b.updatedAt) - new Date(a.updatedAt);
    });

    res.json(sortedList);
  } catch (error) {
    console.error("List conversations error:", error);
    res.status(500).json({ error: "Server error", message: error.message });
  }
}

router.get("/", auth, listConversations);

export async function openAdConversation(req, res) {
  try {
    const { adId, participantId } = req.body;
    if (!adId) return res.status(400).json({ error: "adId required" });

    const ad = await Ad.findById(adId).lean();
    if (!ad) {
      return res.status(400).json({ error: "الإعلان غير موجود" });
    }

    // السماح بفتح المحادثة حتى لو الإعلان غير نشط في حال كان هناك طرف محدد (سياق طلب شراء)
    if (!participantId && ad.status !== "active" && ad.status !== "approved") {
      return res.status(400).json({ error: "هذا الإعلان غير متاح للمراسلة حالياً" });
    }

    const currentUserId = req.user.id;
    let buyerId, targetSellerId;

    // Logic: If participantId is provided (e.g. from Order context)
    if (participantId) {
      // Find conversation between current user and the provided participant
      buyerId = currentUserId;
      targetSellerId = participantId;

      // We must ensure the order of participants doesn't matter for the search
      // The model uses participants: [buyerId, sellerId] but we use $all
    } else {
      // Default behavior (from ProductDetail): requester is buyer, ad owner is seller
      buyerId = currentUserId;
      targetSellerId = ad.userId;

      if (String(targetSellerId) === String(buyerId)) {
        return res.status(400).json({ error: "Cannot message own ad" });
      }
    }

    const blocked = await Block.findOne({
      $or: [
        { blockerId: targetSellerId, blockedId: buyerId },
        { blockerId: buyerId, blockedId: targetSellerId }
      ]
    }).lean();

    if (blocked) return res.status(403).json({ error: "تم الحظر" });

    const { conversation: conv, created } = await findOrCreateAdConversation({
      adId,
      participants: [buyerId, targetSellerId]
    });

    if (created) {
      // زيادة عداد المتواصلين في الإعلان عند فتح أول محادثة بين المشتري والبائع لهذا الإعلان
      try {
        await Ad.findByIdAndUpdate(adId, { $inc: { contactsCount: 1 } });
      } catch (incErr) {
        console.error("Error incrementing contactsCount:", incErr);
      }
    } else {
      if (conv.deletedBy && conv.deletedBy.find(u => String(u) === String(req.user.id))) {
        conv.deletedBy = conv.deletedBy.filter(u => String(u) !== String(req.user.id));
        await conv.save();
      }
    }
    res.json(conv);
  } catch (error) {
    console.error("Open conversation error:", error);
    res.status(500).json({ error: "Server error" });
  }
}

router.post("/open", auth, openAdConversation);

// =============================================
// ADMIN STATIC ROUTES (BEFORE DYNAMIC :id)
// =============================================

router.get("/admin/trash", auth, requireRole(["admin"]), async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const p = Math.max(1, parseInt(page));
    const l = Math.max(1, Math.min(100, parseInt(limit)));

    const [items, total] = await Promise.all([
      Conversation.find({ isDeletedByAdmin: true, isPermanentlyDeleted: false })
        .populate("participants", "name avatar")
        .sort({ deletedByAdminAt: -1 })
        .skip((p - 1) * l)
        .limit(l)
        .lean(),
      Conversation.countDocuments({ isDeletedByAdmin: true, isPermanentlyDeleted: false })
    ]);

    res.json({ items, total, pages: Math.ceil(total / l) });
  } catch (error) {
    res.status(500).json({ error: "Server error" });
  }
});

// =============================================
// DYNAMIC ROUTES (:id and nested)
// =============================================

export async function readConversation(req, res) {
  try {
    const foundConversation = await Conversation.findById(req.params.id);
    const canonicalConversation = await resolveCanonicalConversation(foundConversation);
    if (!canonicalConversation) return res.status(404).json({ error: "Not found" });

    const conv = await Conversation.findById(canonicalConversation._id)
      .populate({
        path: "adId",
        model: "Ad"
      })
      .populate("participants", "name avatar isVerifiedSeller isOnline lastSeen")
      .lean();

    if (!conv) return res.status(404).json({ error: "Not found" });
    if (!conv.participants.find(p => String(p._id || p) === String(req.user.id))) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const participants = Array.isArray(conv.participants) ? conv.participants : [];
    const counterpart = participants.find(p => p && String(p._id || p) !== String(req.user.id));

    let counterpartName = "مستخدم";
    let counterpartId = null;
    let counterpartAvatar = null;
    let counterpartIsVerified = false;
    let counterpartIsOnline = false;
    let counterpartLastSeen = null;

    if (conv.type === "DISPUTE" && conv.title) {
      counterpartName = conv.title;
    } else if (counterpart) {
      let counterpartObj = null;
      if (typeof counterpart === "object" && counterpart._id) {
        counterpartObj = counterpart;
      } else {
        const cid = typeof counterpart === "object" ? counterpart._id : counterpart;
        counterpartObj = await User.findById(cid).select("name avatar isVerifiedSeller isOnline lastSeen").lean();
      }

      if (counterpartObj) {
        counterpartId = counterpartObj._id;
        counterpartName = counterpartObj.name || "مستخدم";
        counterpartAvatar = counterpartObj.avatar;
        counterpartIsVerified = !!counterpartObj.isVerifiedSeller;
        counterpartIsOnline = !!counterpartObj.isOnline;
        counterpartLastSeen = counterpartObj.lastSeen;
      }
    }

    const muted = Array.isArray(conv.mutedFor) ? !!conv.mutedFor.find(u => String(u) === String(req.user.id)) : false;
    const isPinned = Array.isArray(conv.pinnedBy) ? !!conv.pinnedBy.find(u => String(u) === String(req.user.id)) : false;

    const unreadCount = await ConversationMessage.countDocuments({
      conversationId: conv._id,
      senderId: { $ne: req.user.id },
      status: { $ne: "read" },
      deletedBy: { $ne: req.user.id }
    });

    const { directSale, ...conversation } = conv;
    const canCloseSale = participants.length === 2 && !!counterpart && conv.type === "DIRECT" &&
      !conv.isClosed && String(conv.adId?.userId) === String(req.user.id) && isSaleAdAvailable(conv.adId);
    res.json({
      ...conversation,
      canCloseSale,
      unreadCount,
      counterpartName,
      counterpartId,
      counterpartAvatar,
      counterpartIsVerified,
      counterpartIsOnline,
      counterpartLastSeen,
      muted,
      isPinned
    });
  } catch (error) {
    console.error("Get conversation error:", error);
    res.status(500).json({ error: "Server error" });
  }
}

router.get("/:id", auth, readConversation);

export async function readConversationAttachment(req, res) {
  try {
    const { id, filename } = req.params;
    if (!isSafeMessageAttachmentFilename(filename)) return res.sendStatus(404);

    const conversation = await Conversation.findOne({
      _id: id,
      participants: req.user.id
    }).select("_id").lean();
    if (!conversation) return res.sendStatus(404);

    const references = [filename, `uploads/${filename}`, `/uploads/${filename}`, `private/${filename}`];
    const message = await ConversationMessage.findOne({
      conversationId: conversation._id,
      images: { $in: references },
      deletedBy: { $ne: req.user.id },
      isDeleted: { $ne: true }
    }).select("images").lean();
    if (!message) return res.sendStatus(404);

    const attachmentReference = getMessageAttachmentReference(message.images, filename);
    if (!attachmentReference) return res.sendStatus(404);
    const filePath = resolveMessageAttachmentPath(filename, attachmentReference);
    if (!filePath) return res.sendStatus(404);
    return sendMessageAttachment(res, filePath);
  } catch (error) {
    console.error("Conversation attachment access error:", error);
    return res.status(500).json({ error: "Server error" });
  }
}

router.get("/:id/attachments/:filename", auth, readConversationAttachment);

export async function listConversationMessages(req, res) {
  try {
    const foundConversation = await Conversation.findById(req.params.id);
    const canonicalConversation = await resolveCanonicalConversation(foundConversation);
    const conv = canonicalConversation?.toObject ? canonicalConversation.toObject() : canonicalConversation;
    if (!conv) return res.status(404).json({ error: "Not found" });
    if (!conv.participants.find((p) => String(p) === String(req.user.id))) return res.status(403).json({ error: "Forbidden" });

    // Filter out messages deleted by the user
    const msgs = await ConversationMessage.find({
      conversationId: conv._id,
      deletedBy: { $ne: req.user.id },
      isDeleted: { $ne: true }
    }).sort({ createdAt: 1 }).populate("senderId", "name avatar role").lean();

    res.json(msgs);
  } catch {
    res.status(500).json({ error: "Server error" });
  }
}

router.get("/:id/messages", auth, listConversationMessages);

export const conversationSendLimit = rateLimit({ windowMs: 10_000, max: 5 });

export async function sendConversationMessage(req, res) {
  try {
    const { text } = req.body || {};
    const conv = req.messageConversation;
    const counterpart = conv.participants.find((p) => String(p) !== String(req.user.id));
    const blocked = await Block.findOne({ blockerId: counterpart, blockedId: req.user.id }).lean();
    if (blocked) return res.status(403).json({ error: "لا يمكنك مراسلة هذا المستخدم" });
    const filenames = getUploadedMessageAttachmentNames(req.files).map((filename) => `private/${filename}`);
    if (!filenames.length && (!text || !String(text).trim())) return res.status(400).json({ error: "Empty message" });
    const msg = await ConversationMessage.create({
      conversationId: conv._id,
      senderId: req.user.id,
      text: text ? String(text).trim() : "",
      images: filenames.length ? filenames : [],
      status: "sent"
    });
    conv.lastMessage = msg.text;
    // Remove both participants from deletedBy when a new message is sent
    conv.deletedBy = [];
    await conv.save();
    const storeAd = conv.adId
      ? await Ad.findById(conv.adId).select("_id storeProfileId").lean()
      : null;
    const relatedStore = storeAd?.storeProfileId
      ? await StoreProfile.findById(storeAd.storeProfileId).select("_id userId storeType slug").lean()
      : null;
    // Notify all other participants
    for (const participant of conv.participants) {
      if (String(participant) === String(req.user.id)) continue;

      if (relatedStore) {
        const isStoreOwner = String(participant) === String(relatedStore.userId);
        try {
          await createStoreNotification(req.app, {
            storeProfileId: relatedStore._id,
            recipient: isStoreOwner ? "owner" : "subscribers",
            recipientUserId: isStoreOwner ? null : participant,
            type: isStoreOwner
              ? STORE_NOTIFICATION_TYPES.CUSTOMER_MESSAGE
              : STORE_NOTIFICATION_TYPES.MESSAGE_REPLY,
            title: isStoreOwner ? "رسالة جديدة من عميل" : "رد جديد من المتجر",
            body: msg.text || "أرسل الطرف الآخر صورة.",
            link: `/messages?id=${conv._id}`,
            data: { conversationId: String(conv._id), messageId: String(msg._id), adId: String(storeAd._id) }
          });
        } catch (notificationError) {
          console.error("Store conversation notification failed:", notificationError);
        }
      }

      if (!relatedStore) {
        try {
          const muted = (conv.mutedFor || []).find((u) => String(u) === String(participant));
          if (!muted) {
            await createNotification(req.app, {
              userId: participant,
              type: "message",
              title: "رسالة جديدة",
              body: msg.text || "صورة جديدة",
              data: { conversationId: conv._id, adId: conv.adId }
            });
          }
        } catch (err) {
          console.error("Error sending message notification:", err);
        }
      }

      try {
        const io = req.app.get("io");
        if (io) {
          io.to(`user:${participant}`).emit("conversation:new_message", { conversationId: String(conv._id), message: { ...msg.toObject(), createdAt: new Date().toISOString() } });
        }
      } catch {}
    }

    try {
      const io = req.app.get("io");
      if (io) {
        io.to(`conv:${conv._id}`).emit("conversation:new_message", { conversationId: String(conv._id), message: { ...msg.toObject(), createdAt: new Date().toISOString() } });
      }
    } catch {}
    res.status(201).json(msg);
  } catch {
    res.status(500).json({ error: "Server error" });
  }
}

router.post(
  "/:id/messages",
  auth,
  conversationSendLimit,
  requireConversationParticipant,
  uploadMessageImages.array("images", 5),
  rejectClientSuppliedAttachmentRefs,
  sendConversationMessage
);

export async function markConversationRead(req, res) {
  try {
    const conv = await Conversation.findById(req.params.id).lean();
    if (!conv) return res.status(404).json({ error: "Not found" });
    if (!conv.participants.find((p) => String(p) === String(req.user.id))) return res.status(403).json({ error: "Forbidden" });
    await ConversationMessage.updateMany(
      { conversationId: conv._id, status: { $ne: "read" }, senderId: { $ne: req.user.id } },
      { $set: { status: "read" } }
    );
    try {
      const io = req.app.get("io");
      if (io) {
        // Notify all other participants that messages were read
        for (const participant of conv.participants) {
          if (String(participant) === String(req.user.id)) continue;
          io.to(`user:${participant}`).emit("conversation:read", { conversationId: String(conv._id) });
        }
      }
    } catch {}
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: "Server error" });
  }
}

router.patch("/:id/read", auth, markConversationRead);

export async function muteConversation(req, res) {
  try {
    const conv = await Conversation.findById(req.params.id);
    if (!conv) return res.status(404).json({ error: "Not found" });
    if (!conv.participants.find((p) => String(p) === String(req.user.id))) return res.status(403).json({ error: "Forbidden" });

    const mutedFor = conv.mutedFor || [];
    if (!mutedFor.find(u => String(u) === String(req.user.id))) {
      conv.mutedFor = [...mutedFor, req.user.id];
      await conv.save();
    }
    res.json({ muted: true });
  } catch {
    res.status(500).json({ error: "Server error" });
  }
}

router.patch("/:id/mute", auth, muteConversation);

export async function unmuteConversation(req, res) {
  try {
    const conv = await Conversation.findById(req.params.id);
    if (!conv) return res.status(404).json({ error: "Not found" });
    if (!conv.participants.find((p) => String(p) === String(req.user.id))) return res.status(403).json({ error: "Forbidden" });

    conv.mutedFor = (conv.mutedFor || []).filter(u => String(u) !== String(req.user.id));
    await conv.save();
    res.json({ muted: false });
  } catch {
    res.status(500).json({ error: "Server error" });
  }
}

router.patch("/:id/unmute", auth, unmuteConversation);

const saleCurrencies = new Set(["YER_ADEN", "YER_SANAA", "SAR", "USD"]);
const saleError = (status, message) => Object.assign(new Error(message), { status });
const isSaleAdAvailable = (ad) => !!ad && !ad.sold && !ad.isDeleted && !ad.isArchived &&
  (!ad.adType || ad.adType === "sell") && ["approved", "AVAILABLE"].includes(ad.status);

export async function closeConversationSale(req, res) {
  const { finalPrice, finalCurrency } = req.body || {};
  const price = finalPrice == null ? 0 : Number(finalPrice);
  if (!mongoose.isObjectIdOrHexString(req.params.id) || !Number.isFinite(price) || price < 0 ||
      (finalCurrency && !saleCurrencies.has(finalCurrency))) {
    return res.status(400).json({ error: "بيانات البيع غير صالحة" });
  }

  try {
    const result = await mongoose.connection.transaction(async (session) => {
      const conv = await Conversation.findById(req.params.id)
        .select("+directSale.sellerId +directSale.price +directSale.currency").session(session);
      if (!conv || conv.mergedInto || conv.isPermanentlyDeleted || conv.isDeletedByAdmin || !conv.adId) {
        throw saleError(404, "المحادثة غير موجودة");
      }
      const sellerId = String(req.user.id);
      const participants = new Set(conv.participants.map(String));
      if (conv.type !== "DIRECT" || participants.size !== 2 || !participants.has(sellerId)) {
        throw saleError(403, "غير مصرح لك بإغلاق هذه المحادثة");
      }
      if (conv.directSale?.sellerId) {
        if (String(conv.directSale.sellerId) !== sellerId) throw saleError(403, "غير مصرح لك بإغلاق هذه المحادثة");
        if ((price && price !== conv.directSale.price) || (finalCurrency && finalCurrency !== conv.directSale.currency)) {
          throw saleError(409, "أُتم البيع سابقًا ببيانات مختلفة");
        }
        return { sale: { price: conv.directSale.price, currency: conv.directSale.currency, closedAt: conv.closedAt } };
      }

      const buyerId = [...participants].find((id) => id !== sellerId);
      const ad = await Ad.findById(conv.adId).session(session).populate("categoryId", "name");
      if (!ad || String(ad.userId) !== sellerId) throw saleError(403, "غير مصرح لك بإغلاق هذه المحادثة");
      if (conv.isClosed || !isSaleAdAvailable(ad)) {
        throw saleError(409, "الإعلان غير متاح للبيع");
      }
      if (await User.countDocuments({ _id: { $in: [sellerId, buyerId] }, isDeleted: { $ne: true } }).session(session) !== 2) {
        throw saleError(409, "أحد طرفي المحادثة غير متاح");
      }

      const salePrice = price || Number(ad.price) || 0;
      const currency = finalCurrency || ad.currency || "YER_ADEN";
      const closedAt = new Date();
      await Ad.updateOne({ _id: ad._id }, {
        $set: { sold: true, status: "sold", soldAt: closedAt, buyerId, buyerType: "DIRECT" }
      }, { session, runValidators: true });

      let commissionId;
      if (AD_COMMISSION_ENABLED) {
        const commissionAmount = calculateSellerCommission(salePrice);
        const [commission] = await mongoose.model("Commission").create([{
          adId: ad._id, sellerId, buyerId, price: salePrice, currency, commissionAmount,
          status: "unpaid", commissionStatus: "pending_payment", soldAt: closedAt
        }], { session });
        commissionId = commission._id;
        await mongoose.model("SoldListing").create([{
          adId: ad._id, sellerId, buyerId, title: ad.title, price: salePrice, currency,
          categoryName: ad.categoryId?.name || "N/A", images: ad.images || [], commissionId,
          commissionAmount, commissionStatus: commission.status, soldAt: closedAt, buyerType: "DIRECT"
        }], { session });
      }

      const message = `تم إغلاق المحادثة لأن السلعة تم بيعها بمبلغ ${salePrice} ${currency}.`;
      conv.set({
        isClosed: true, closedAt, lastMessage: message,
        directSale: { sellerId, buyerId, price: salePrice, currency, commissionId }
      });
      await conv.save({ session });
      const [msg] = await ConversationMessage.create([{
        conversationId: conv._id, senderId: sellerId, text: message, status: "sent"
      }], { session });

      return { sale: { price: salePrice, currency, closedAt }, conv, buyerId, ad, msg };
    });

    if (result.msg) {
      const { conv, buyerId, ad, msg } = result;
      try {
        const io = req.app.get("io");
        const event = { conversationId: String(conv._id), message: msg.toObject() };
        io?.to(`conv:${conv._id}`).emit("conversation:closed", { conversationId: event.conversationId });
        io?.to(`conv:${conv._id}`).to(`user:${buyerId}`).emit("conversation:new_message", event);
        const seller = await User.findById(req.user.id).select("name").lean();
        await createNotification(req.app, {
          userId: buyerId, type: "ad_status", title: "تم إتمام عملية البيع",
          body: `لقد قام ${seller?.name || "البائع"} بتحديدك كمشتري لإعلان "${ad.title}". يمكنك الآن تقييم تجربتك معه.`,
          data: { adId: ad._id, conversationId: conv._id }
        });
      } catch (error) {
        console.error("Sale notification failed:", error);
      }
    }
    return res.json({ ok: true, sale: result.sale });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    console.error("Close conversation error:", error);
    return res.status(500).json({ error: "Server error" });
  }
}

router.patch("/:id/close", auth, closeConversationSale);

export async function pinConversation(req, res) {
  try {
    const conv = await Conversation.findById(req.params.id);
    if (!conv) return res.status(404).json({ error: "المحادثة غير موجودة" });
    if (!conv.participants.find((p) => String(p) === String(req.user.id))) return res.status(403).json({ error: "غير مصرح لك" });

    const pinnedBy = conv.pinnedBy || [];
    if (!pinnedBy.find(u => String(u) === String(req.user.id))) {
      conv.pinnedBy = [...pinnedBy, req.user.id];
      await conv.save();
    }
    res.json({ isPinned: true });
  } catch {
    res.status(500).json({ error: "Server error" });
  }
}

router.patch("/:id/pin", auth, pinConversation);

export async function unpinConversation(req, res) {
  try {
    const conv = await Conversation.findById(req.params.id);
    if (!conv) return res.status(404).json({ error: "المحادثة غير موجودة" });
    if (!conv.participants.find((p) => String(p) === String(req.user.id))) return res.status(403).json({ error: "غير مصرح لك" });

    conv.pinnedBy = (conv.pinnedBy || []).filter(u => String(u) !== String(req.user.id));
    await conv.save();
    res.json({ isPinned: false });
  } catch {
    res.status(500).json({ error: "Server error" });
  }
}

router.patch("/:id/unpin", auth, unpinConversation);

export async function hideConversation(req, res) {
  try {
    const conv = await Conversation.findById(req.params.id);
    if (!conv) return res.status(404).json({ error: "المحادثة غير موجودة" });
    if (!conv.participants.find((p) => String(p) === String(req.user.id))) return res.status(403).json({ error: "غير مصرح لك" });

    // Add user to deletedBy instead of actual deletion to hide it for this user
    const deletedBy = conv.deletedBy || [];
    if (!deletedBy.find(u => String(u) === String(req.user.id))) {
      conv.deletedBy = [...deletedBy, req.user.id];
      await conv.save();
    }

    // Also mark all current messages as deleted for this user
    await ConversationMessage.updateMany(
      { conversationId: conv._id, deletedBy: { $ne: req.user.id } },
      { $push: { deletedBy: req.user.id } }
    );

    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: "Server error" });
  }
}

router.delete("/:id", auth, hideConversation);

export async function hideConversationMessage(req, res) {
  try {
    const conv = await Conversation.findById(req.params.id);
    if (!conv) return res.status(404).json({ error: "المحادثة غير موجودة" });
    if (!conv.participants.find((p) => String(p) === String(req.user.id))) return res.status(403).json({ error: "غير مصرح لك" });

    const msg = await ConversationMessage.findOne({ _id: req.params.messageId, conversationId: conv._id });
    if (!msg) return res.status(404).json({ error: "الرسالة غير موجودة" });

    const deletedBy = msg.deletedBy || [];
    if (!deletedBy.find(u => String(u) === String(req.user.id))) {
      msg.deletedBy = [...deletedBy, req.user.id];
      await msg.save();
    }

    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: "Server error" });
  }
}

router.delete("/:id/messages/:messageId", auth, hideConversationMessage);

router.post("/:id/admin-trash", auth, requireRole(["admin"]), async (req, res) => {
  try {
    const conv = await Conversation.findById(req.params.id);
    if (!conv) return res.status(404).json({ error: "المحادثة غير موجودة" });
    if (conv.isDeletedByAdmin) return res.status(400).json({ error: "المحادثة موجودة في سلة المهملات بالفعل" });

    conv.isDeletedByAdmin = true;
    conv.deletedByAdminAt = new Date();
    conv.deletedByAdminId = req.user.id;
    await conv.save();

    res.json({ ok: true, message: "تم نقل المحادثة إلى سلة المهملات" });
  } catch (error) {
    res.status(500).json({ error: "Server error" });
  }
});

router.post("/:id/admin-restore", auth, requireRole(["admin"]), async (req, res) => {
  try {
    const conv = await Conversation.findById(req.params.id);
    if (!conv) return res.status(404).json({ error: "المحادثة غير موجودة" });
    if (!conv.isDeletedByAdmin) return res.status(400).json({ error: "المحادثة ليست في سلة المهملات" });

    conv.isDeletedByAdmin = false;
    conv.deletedByAdminAt = null;
    conv.deletedByAdminId = null;
    await conv.save();

    res.json({ ok: true, message: "تم استعادة المحادثة بنجاح" });
  } catch (error) {
    res.status(500).json({ error: "Server error" });
  }
});

router.delete("/:id/admin-permanent", auth, requireRole(["admin"]), async (req, res) => {
  try {
    const conv = await Conversation.findById(req.params.id);
    if (!conv) return res.status(404).json({ error: "المحادثة غير موجودة" });

    await ConversationMessage.deleteMany({ conversationId: conv._id });
    await Conversation.findByIdAndDelete(conv._id);

    res.json({ ok: true, message: "تم حذف المحادثة نهائياً" });
  } catch (error) {
    res.status(500).json({ error: "Server error" });
  }
});

export default router;
