import { Router } from "express";
import { createHash } from "node:crypto";
import { unlink } from "node:fs/promises";
import mongoose from "mongoose";
import auth from "../middleware/auth.js";
import { requireRole } from "../middleware/roles.js";
import Order from "../models/Order.js";
import Dispute from "../models/Dispute.js";
import Review from "../models/Review.js";
import Ad from "../models/Ad.js";
import Joi from "joi";
import { validateBody, validateParams } from "../middleware/validate.js";
import { receiptsDir, uploadReceipt } from "../middleware/upload.js";
import { releaseBalance, withFinancialTransaction } from "../services/walletService.js";
import { createAdminNotification, createNotification } from "../services/notificationService.js";
import User from "../models/User.js";
import { buildPaymentProofTransition, buildReplacementPaymentDetails } from "../utils/orderPaymentState.js";
import { sendAdminEmail } from "../utils/sendEmail.js";
import ReferralEngine from "../engines/ReferralEngine.js";
import { calculateBuyerServiceFee, calculateSellerCommission } from "../config/commission.js";
import { openAdConversation } from "./conversations.js";
import { isSafePrivateFilename } from "../lib/safePrivateFilename.js";

const router = Router();

function marketplaceOrderFilter(id) {
  return { _id: id, orderType: { $ne: "store" }, storeProfileId: null };
}

const hash = (value) => createHash("sha256").update(value).digest("hex");
const removeUnusedReceipts = (files, used) => Promise.all(files.filter((file) => !used.has(file.filename)).map((file) =>
  unlink(file.path).catch((error) => { if (error.code !== "ENOENT") console.error("Secure receipt cleanup failed:", error); })));

// 1. إنشاء طلب شراء آمن (Buyer)
export const secureOrderCreate = [
  requireRole(["buyer", "user"]),
  validateBody(Joi.object({
    adId: Joi.string().length(24).hex().required(),
    finalPrice: Joi.number().min(0).optional(),
    shippingFee: Joi.number().min(0).default(0),
    shippingCurrency: Joi.string().valid("YER", "YER_ADEN", "YER_SANAA", "SAR", "USD").default("YER"),
    shippingPayer: Joi.string().valid("buyer", "seller", "none").default("buyer"),
    notes: Joi.string().allow(""),
    currency: Joi.string().valid("YER", "YER_ADEN", "YER_SANAA", "SAR", "USD").default("YER"),
    agreedTerms: Joi.boolean().valid(true).required(),
    idempotencyKey: Joi.string().pattern(/^[A-Za-z0-9._:-]{8,128}$/)
  })),
  async (req, res) => {
    try {
      const { adId, finalPrice, shippingFee, shippingCurrency, shippingPayer, notes, agreedTerms, currency, idempotencyKey } = req.body;
      if (req.nativeAccount && !idempotencyKey) return res.status(400).json({ error: "مفتاح منع تكرار طلب الشراء مطلوب." });
      const orderId = idempotencyKey ? new mongoose.Types.ObjectId(hash(`secure-order:${req.user.id}:${idempotencyKey}`).slice(0, 24)) : undefined;
      const fingerprint = orderId ? hash(JSON.stringify([adId, finalPrice, shippingFee, shippingCurrency, shippingPayer, notes, agreedTerms, currency])) : undefined;
      const findReplay = () => Order.findOne({ ...marketplaceOrderFilter(orderId), buyer: req.user.id }).select("+secureRequestFingerprint").lean();
      const replay = (previous) => {
        const { secureRequestFingerprint, ...result } = previous;
        return secureRequestFingerprint === fingerprint ? res.json(result) : res.status(409).json({ error: "استُخدم مفتاح منع التكرار لطلب مختلف." });
      };
      if (orderId) {
        const previous = await findReplay();
        if (previous) return replay(previous);
      }
      
      // جلب بيانات الإعلان من قاعدة البيانات حصراً
      const ad = await Ad.findById(adId).lean();

      if (!ad || ad.status !== "approved") {
        return res.status(400).json({ error: "الإعلان غير صالح أو غير متوفر حالياً." });
      }

      if (ad.storeProfileId) {
        return res.status(400).json({
          error: "هذا المنتج تابع لمتجر. يرجى طلبه من صفحة المتجر أو عبر سلة المتجر."
        });
      }
      
      if (!ad.userId) {
          return res.status(400).json({ error: "هذا الإعلان غير مرتبط بمستخدم، لا يمكن إتمام عملية الشراء." });
      }

      if (ad.userId.toString() === req.user.id) {
          return res.status(400).json({ error: "لا يمكنك شراء منتجك الخاص." });
      }

      const sFee = Number(shippingFee) || 0;
      const requestedPrice = Number(finalPrice);
      const price = Number.isFinite(requestedPrice) && requestedPrice > 0
        ? requestedPrice
        : ad.price;
      
      // حساب العمولات (3% على المشتري، 1% على البائع)
      const buyerServiceFee = calculateBuyerServiceFee(price);
      const sellerCommission = calculateSellerCommission(price);
      
      // الحسابات المالية (بالعملة الأساسية للمنتج)
      let totalAmount = price + buyerServiceFee;
      let sellerAmount = price - sellerCommission; 

      if (shippingPayer === "buyer" && shippingCurrency === currency) {
        totalAmount += sFee;
      }
      
      const platformFee = buyerServiceFee + sellerCommission;

      let order;
      try {
        order = await Order.create({
        ...(orderId ? { _id: orderId, secureRequestFingerprint: fingerprint } : {}),
        buyer: req.user.id,
        seller: ad.userId,
        ad: ad._id,
        status: "PENDING_SELLER_APPROVAL",
        amount: price,
        shippingFee: sFee,
        shippingCurrency: shippingCurrency || currency,
        shippingPayer,
        totalAmount,
        currency,
        buyerServiceFee,
        sellerCommission,
        platformFee,
        sellerAmount,
        agreedTerms,
        notes
        });
      } catch (error) {
        if (orderId && error.code === 11000) {
          const previous = await findReplay();
          if (previous) return replay(previous);
        }
        throw error;
      }

      // إشعار للبائع
      try {
        const deliveryText = 
          shippingPayer === "buyer" ? "على المشتري" : 
          shippingPayer === "seller" ? "على البائع" : "لا يوجد / استلام مباشر";

        const details = `
السعر المتفق عليه: ${price} ${currency}
التوصيل: ${deliveryText}
رسوم التوصيل: ${sFee} ${shippingCurrency || currency}
ملاحظات: ${notes || "لا يوجد"}
        `.trim();

        await createNotification(req.app, {
          userId: ad.userId,
          title: "طلب شراء جديد",
          body: `لديك طلب شراء آمن جديد للإعلان: ${ad.title}.\n${details}`,
          type: "order",
          data: { orderId: order._id },
          email: false
        });

      } catch (notifErr) {
        console.error("Failed to send order notification to seller:", notifErr);
        // لا نريد تعطيل الطلب إذا فشل الإشعار فقط
      }

      if (!orderId) return res.status(201).json(order);
      const { secureRequestFingerprint, ...result } = order.toObject();
      res.status(201).json(result);
    } catch (err) {
      console.error("Create order error details:", {
        message: err.message,
        stack: err.stack,
        body: req.body,
        user: req.user.id
      });
      res.status(500).json({ error: "حدث خطأ في الخادم أثناء إنشاء الطلب." });
    }
  }
];
router.post("/", auth, ...secureOrderCreate);

// 2. موافقة البائع على الطلب (Seller)
export const secureOrderApprove = [
  requireRole(["seller", "user"]),
  validateParams(Joi.object({ id: Joi.string().length(24).hex().required() })),
  async (req, res) => {
    try {
      const order = await Order.findOne(marketplaceOrderFilter(req.params.id));
      if (!order) return res.status(404).json({ error: "الطلب غير موجود." });
      if (order.seller.toString() !== req.user.id) return res.status(403).json({ error: "غير مسموح لك بهذا الإجراء." });
      if (order.status !== "PENDING_SELLER_APPROVAL") return res.status(400).json({ error: "حالة الطلب لا تسمح بالموافقة." });

      const updated = await Order.findOneAndUpdate({ ...marketplaceOrderFilter(order._id), seller: req.user.id, status: "PENDING_SELLER_APPROVAL" },
        { $set: { status: "AWAITING_PAYMENT" } }, { new: true });
      if (!updated) return res.status(409).json({ error: "تغيرت حالة الطلب." });

      // إشعار للمشتري
      await createNotification(req.app, {
        userId: order.buyer,
        title: "تمت الموافقة على طلبك",
        body: `وافق البائع على طلب الشراء الخاص بك. يرجى إتمام عملية الدفع خلال 12 ساعة.`,
        type: "order",
        data: { orderId: order._id }
      });

      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: "حدث خطأ في الخادم." });
    }
  }
];
router.patch("/:id/approve", auth, ...secureOrderApprove);

// 2.1 رفض البائع للطلب (Seller)
export const secureOrderReject = [
  requireRole(["seller", "user"]),
  validateParams(Joi.object({ id: Joi.string().length(24).hex().required() })),
  validateBody(Joi.object({ reason: Joi.string().allow("").optional() })),
  async (req, res) => {
    try {
      const order = await Order.findOne(marketplaceOrderFilter(req.params.id));
      if (!order) return res.status(404).json({ error: "الطلب غير موجود." });
      if (order.seller.toString() !== req.user.id) return res.status(403).json({ error: "غير مسموح لك بهذا الإجراء." });
      if (order.status !== "PENDING_SELLER_APPROVAL") return res.status(400).json({ error: "حالة الطلب لا تسمح بالرفض." });

      const updated = await Order.findOneAndUpdate({ ...marketplaceOrderFilter(order._id), seller: req.user.id, status: "PENDING_SELLER_APPROVAL" },
        { $set: { status: "CANCELLED", notes: (order.notes || "") + `\nسبب الرفض: ${req.body.reason || "لم يذكر"}` } }, { new: true });
      if (!updated) return res.status(409).json({ error: "تغيرت حالة الطلب." });

      // إشعار للمشتري
      try {
        await createNotification(req.app, {
          userId: order.buyer,
          title: "تم رفض طلب الشراء",
          body: `نعتذر منك، قام البائع برفض طلب الشراء الخاص بك للطلب #${order._id.toString().slice(-6).toUpperCase()}. السبب: ${req.body.reason || "غير محدد"}.`,
          type: "order",
          data: { orderId: order._id }
        });
      } catch (notifErr) {
        console.error("Notification to buyer failed:", notifErr);
      }

      res.json(updated);
    } catch (err) {
      console.error("Reject order error:", err);
      res.status(500).json({ error: "حدث خطأ في الخادم." });
    }
  }
];
router.patch("/:id/reject", auth, ...secureOrderReject);

// 3. المشتري يرسل بيانات الدفع (Buyer)
export const secureOrderPay = [
  requireRole(["buyer", "user"]),
  validateParams(Joi.object({ id: Joi.string().length(24).hex().required() })),
  uploadReceipt,
  async (req, res) => {
    const used = new Set();
    const receiptFiles = req.files || [];
    try {
      const { bankName, transactionNumber } = req.body;

      if (typeof bankName !== "string" || !bankName.trim() || !transactionNumber) {
        return res.status(400).json({ error: "يرجى إدخال اسم البنك ورقم الحوالة." });
      }

      const order = await Order.findOne(marketplaceOrderFilter(req.params.id));
      if (!order) return res.status(404).json({ error: "الطلب غير موجود." });
      
      if (order.buyer.toString() !== req.user.id) {
        return res.status(403).json({ error: "غير مسموح لك بهذا الإجراء." });
      }
      if (order.status !== "AWAITING_PAYMENT") {
        return res.status(400).json({ error: "حالة الطلب لا تسمح بإرسال بيانات الدفع." });
      }

      const tNumbers = Array.isArray(transactionNumber) ? transactionNumber : [transactionNumber];
      
      const processedFiles = receiptFiles.map((file, idx) => ({
        transactionNumber: String(tNumbers[idx] || tNumbers[0] || "").trim(),
        receiptImage: `receipts/${file.filename}`
      }));
      const newPayments = processedFiles.filter(p => p.transactionNumber !== "");

      if (newPayments.length === 0) {
        console.log("Error: No valid payments found in request");
        return res.status(400).json({ error: "يجب رفع سند دفع واحد على الأقل مع رقم العملية." });
      }

      const paymentDetails = buildReplacementPaymentDetails(bankName, newPayments, order.paymentDetails?.payments || []);
      const transition = buildPaymentProofTransition(order._id, req.user.id, paymentDetails);
      for (const payment of newPayments) used.add(payment.receiptImage.slice("receipts/".length));
      const updatedOrder = await Order.findOneAndUpdate(
        transition.filter,
        transition.update,
        { new: true }
      );
      if (!updatedOrder) {
        used.clear();
        return res.status(400).json({ error: "حالة الطلب لا تسمح بإرسال بيانات الدفع." });
      }

      // إنشاء إشعار لحظي للأدمن
      try {
        const buyer = await User.findById(req.user.id).select("name").lean();
        console.log("Creating admin notification for buyer:", buyer?.name);
        await createAdminNotification(req.app, {
          type: "order_payment",
          title: "بيانات دفع جديدة",
          message: `قام المشتري ${buyer?.name || "غير معروف"} برفع بيانات الدفع للطلب #${updatedOrder._id.toString().slice(-6).toUpperCase()}`,
          link: "/admin/escrow",
          data: { orderId: updatedOrder._id, amount: updatedOrder.totalAmount, currency: updatedOrder.currency }
        });

        console.log("Admin notification emitted");
      } catch (notifErr) {
        console.error("Admin notification failed (non-critical):", notifErr);
      }

      // إرسال إيميل للأدمن
      try {
        const buyer = await User.findById(req.user.id).select("name email phone").lean();
        const formattedAmount = `${(updatedOrder.totalAmount || 0).toLocaleString()} ${updatedOrder.currency || ''}`;
        
        console.log("Sending admin email...");
        await sendAdminEmail({
          subject: `📦 طلب دفع جديد - #${order._id.toString().slice(-6).toUpperCase()}`,
          html: `
            <div dir="rtl" style="font-family: 'Tajawal', sans-serif; padding: 20px; background-color: #f8fafc; color: #1e293b;">
              <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 24px; padding: 30px; box-shadow: 0 10px 15px -3px rgba(0,0,0,0.1);">
                <div style="text-align: center; margin-bottom: 25px;">
                  <span style="background-color: #dbeafe; color: #2563eb; padding: 8px 20px; border-radius: 12px; font-weight: 900; font-size: 12px; letter-spacing: 1px;">إشعار دفع جديد</span>
                  <h2 style="margin-top: 15px; color: #0f172a; font-size: 24px; font-weight: 900;">وصلت بيانات دفع جديدة للمراجعة</h2>
                </div>

                <div style="background-color: #f1f5f9; border-radius: 20px; padding: 20px; margin-bottom: 25px;">
                  <div style="margin-bottom: 15px; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px;">
                    <span style="color: #64748b; font-size: 12px; font-weight: bold;">رقم الطلب:</span>
                    <span style="float: left; color: #0f172a; font-weight: 900;">#${updatedOrder._id.toString().toUpperCase()}</span>
                  </div>
                  <div style="margin-bottom: 15px; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px;">
                    <span style="color: #64748b; font-size: 12px; font-weight: bold;">المشتري:</span>
                    <span style="float: left; color: #0f172a; font-weight: 900;">${buyer?.name}</span>
                  </div>
                  <div style="margin-bottom: 15px; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px;">
                    <span style="color: #64748b; font-size: 12px; font-weight: bold;">هاتف المشتري:</span>
                    <span style="float: left; color: #0f172a; font-weight: 900;">${buyer?.phone || "غير متوفر"}</span>
                  </div>
                  <div style="margin-bottom: 5px;">
                    <span style="color: #64748b; font-size: 12px; font-weight: bold;">المبلغ الإجمالي:</span>
                    <span style="float: left; color: #2563eb; font-weight: 900; font-size: 18px;">${formattedAmount}</span>
                  </div>
                </div>

                <div style="background-color: #fffbeb; border: 1px solid #fef3c7; border-radius: 20px; padding: 20px; margin-bottom: 25px;">
                  <h4 style="margin: 0 0 15px 0; color: #92400e; font-size: 14px; font-weight: 900;">تفاصيل الحوالة المستلمة:</h4>
                  <p style="margin: 5px 0; font-size: 13px;"><strong>البنك:</strong> ${updatedOrder.paymentDetails.bankName}</p>
                  <p style="margin: 10px 0; font-size: 13px; font-weight: bold; color: #b45309;">السندات المرفوعة: ${updatedOrder.paymentDetails.payments.length} سند</p>
                  <div style="display: flex; gap: 10px; margin-top: 10px;">
                    ${updatedOrder.paymentDetails.payments.map((p, i) => `
                      <div style="font-size: 11px; color: #d97706;">رقم العملية ${i+1}: ${p.transactionNumber}</div>
                    `).join('')}
                  </div>
                </div>

                <div style="text-align: center;">
                  <a href="${process.env.FRONTEND_URL || "https://souqak-yem.com"}/admin/escrow" style="display: inline-block; background-color: #2563eb; color: #ffffff; padding: 16px 40px; border-radius: 16px; text-decoration: none; font-weight: 900; font-size: 16px; box-shadow: 0 10px 15px -3px rgba(37, 99, 235, 0.3);">مراجعة الطلب الآن</a>
                  <p style="margin-top: 20px; color: #94a3b8; font-size: 11px;">هذا إيميل آلي، يرجى عدم الرد عليه.</p>
                </div>
              </div>
            </div>
          `
        });
        console.log("Admin email sent");
      } catch (emailErr) {
        console.error("Admin email notification failed (non-critical):", emailErr);
      }

      res.json(updatedOrder);
    } catch (err) {
      console.error("CRITICAL ERROR in Order Pay:", err);
      res.status(500).json({ 
        error: "حدث خطأ داخلي في الخادم أثناء حفظ بيانات الدفع.",
        message: err.message,
        stack: process.env.NODE_ENV === 'development' ? err.stack : undefined
      });
    } finally {
      await removeUnusedReceipts(receiptFiles, used);
    }
  }
];
router.patch("/:id/pay", auth, ...secureOrderPay);

// 4. البائع يشحن المنتج (Seller)
export const secureOrderShip = [
  requireRole(["seller", "user"]),
  validateParams(Joi.object({ id: Joi.string().length(24).hex().required() })),
  uploadReceipt, // Reuse existing receipt upload middleware (saves to uploads/receipts)
  async (req, res) => {
    const used = new Set();
    const files = req.files || [];
    try {
      const { error, value } = Joi.object({ company: Joi.string().required(), trackingNumber: Joi.string().required() })
        .validate(req.body, { abortEarly: false, stripUnknown: true });
      if (error || !value) return res.status(400).json({ error: "يرجى إدخال شركة الشحن ورقم التتبع." });
      const order = await Order.findOne(marketplaceOrderFilter(req.params.id));
      if (!order) return res.status(404).json({ error: "الطلب غير موجود." });
      if (order.seller.toString() !== req.user.id) return res.status(403).json({ error: "غير مسموح لك بهذا الإجراء." });
      if (order.status !== "PAID_CONFIRMED") return res.status(400).json({ error: "يجب انتظار تأكيد الدفع من الإدارة قبل الشحن." });

      const shippingDetails = {
        company: value.company,
        trackingNumber: value.trackingNumber,
        shippedAt: new Date()
      };

      if (files.length) {
        shippingDetails.shippingReceipt = `receipts/${files[0].filename}`;
        used.add(files[0].filename);
      }
      const updated = await Order.findOneAndUpdate({ ...marketplaceOrderFilter(order._id), seller: req.user.id, status: "PAID_CONFIRMED" },
        { $set: { shippingDetails, status: "SHIPPED" } }, { new: true });
      if (!updated) { used.clear(); return res.status(409).json({ error: "تغيرت حالة الطلب." }); }

      // إشعار للمشتري
      try {
        await createNotification(req.app, {
          userId: order.buyer,
          title: "تم شحن طلبك",
          body: `قام البائع بشحن المنتج عبر شركة ${req.body.company}. رقم التتبع: ${req.body.trackingNumber}. سيتم تحويل المبلغ للبائع تلقائياً بعد مرور 7 أيام إذا لم يتم تأكيد الاستلام أو فتح نزاع.`,
          type: "order",
          data: { orderId: order._id }
        });
      } catch (notifErr) {
        console.error("Notification to buyer failed:", notifErr);
      }

      res.json(updated);
    } catch (err) {
      console.error("Ship order error:", err);
      res.status(500).json({ error: "حدث خطأ في الخادم أثناء تحديث حالة الشحن." });
    } finally {
      await removeUnusedReceipts(files, used);
    }
  }
];
router.patch("/:id/ship", auth, ...secureOrderShip);

// 5. المشتري يؤكد الاستلام (Buyer)
export const secureOrderDelivery = [
  requireRole(["buyer", "user"]),
  validateParams(Joi.object({ id: Joi.string().length(24).hex().required() })),
  async (req, res) => {
    try {
      const currentOrder = await Order.findOne(marketplaceOrderFilter(req.params.id));
      if (!currentOrder) return res.status(404).json({ error: "الطلب غير موجود." });
      if (currentOrder.buyer.toString() !== req.user.id) return res.status(403).json({ error: "غير مسموح لك بهذا الإجراء." });
      if (currentOrder.status !== "SHIPPED") {
        return res.status(400).json({
          error: `لا يمكنك تأكيد الاستلام الآن. حالة الطلب الحالية هي: ${currentOrder.status}. يجب أن يقوم البائع بشحن المنتج أولاً.`
        });
      }

      const order = await withFinancialTransaction(async (session) => {
        const claimedOrder = await Order.findOneAndUpdate(
          {
            ...marketplaceOrderFilter(req.params.id),
            buyer: req.user.id,
            status: "SHIPPED"
          },
          { $set: { status: "DELIVERED" } },
          { new: true, session }
        );
        if (!claimedOrder) return null;

        if (!claimedOrder.seller) throw new Error("بيانات البائع غير متوفرة في الطلب.");

        const amountToRelease = Number(claimedOrder.sellerAmount) || 0;
        if (amountToRelease > 0) {
          await releaseBalance(
            claimedOrder.seller,
            amountToRelease,
            claimedOrder._id,
            claimedOrder.currency,
            "PRODUCT",
            { session }
          );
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

      if (!order) return res.status(400).json({ error: "حالة الطلب لا تسمح بتأكيد الاستلام." });

      try {
        await ReferralEngine.createSafePurchaseCommission(order);
      } catch (commissionErr) {
        console.error("Safe-purchase referral commission creation failed:", commissionErr);
      }

      // إشعار للبائع
      try {
        await createNotification(req.app, {
          userId: order.seller,
          title: "تم استلام الطلب",
          body: `أكد المشتري استلام المنتج للطلب #${order._id}. تم نقل الرصيد إلى محفظتك كأرصدة متاحة.`,
          type: "order",
          data: { orderId: order._id }
        });
      } catch (notifErr) {
        console.error("Notification to seller failed:", notifErr);
      }

      res.json(order);
    } catch (err) {
      console.error("Confirm delivery error details:", {
        orderId: req.params.id,
        userId: req.user.id,
        message: err.message,
        stack: err.stack
      });
      res.status(500).json({ 
        error: "حدث خطأ في الخادم أثناء تأكيد الاستلام.",
        details: err.message,
        stack: process.env.NODE_ENV === "development" ? err.stack : undefined
      });
    }
  }
];
router.patch("/:id/confirm-delivery", auth, ...secureOrderDelivery);

// 6. فتح نزاع (Buyer or Seller)
export const secureOrderDispute = [
  validateParams(Joi.object({ id: Joi.string().length(24).hex().required() })),
  validateBody(Joi.object({
    reason: Joi.string().required(),
    details: Joi.string().allow(""),
    evidence: Joi.array().items(Joi.string()).default([])
  })),
  async (req, res) => {
    try {
      const order = await Order.findOne(marketplaceOrderFilter(req.params.id));
      if (!order) return res.status(404).json({ error: "الطلب غير موجود." });
      
      // التأكد من أن المستخدم طرف في الطلب
      if (order.buyer.toString() !== req.user.id && order.seller.toString() !== req.user.id) {
          return res.status(403).json({ error: "غير مسموح لك بفتح نزاع على هذا الطلب." });
      }

        // لا يمكن فتح نزاع قبل تأكيد الدفع أو بعد تأكيد الاستلام
        if (!["PAID_CONFIRMED", "SHIPPED"].includes(order.status)) {
          return res.status(400).json({ error: "يمكن فتح النزاع بعد تأكيد الدفع وقبل تأكيد الاستلام فقط." });
      }

      const dispute = await withFinancialTransaction(async (session) => {
        const claimed = await Order.findOneAndUpdate({ ...marketplaceOrderFilter(order._id),
          $or: [{ buyer: req.user.id }, { seller: req.user.id }], status: { $in: ["PAID_CONFIRMED", "SHIPPED"] } },
        { $set: { status: "DISPUTED" } }, { session, new: true });
        if (!claimed) return null;
        const [created] = await Dispute.create([{ order: order._id, openedBy: req.user.id, ...req.body }], { session });
        return created;
      });
      if (!dispute) return res.status(409).json({ error: "تغيرت حالة الطلب." });

      // إشعار لحظي للأدمن
      try {
        const initiator = await User.findById(req.user.id).select("name").lean();
        await createAdminNotification(req.app, {
          type: "dispute",
          title: "نزاع جديد",
          message: `قام ${initiator?.name || "مستخدم"} بفتح نزاع على الطلب #${order._id.toString().slice(-6).toUpperCase()}`,
          link: "/admin/escrow",
          data: { disputeId: dispute._id, orderId: order._id }
        });

      } catch (notifErr) {
        console.error("Admin dispute notification failed:", notifErr);
      }

      // إرسال إيميل للأدمن
      try {
        const initiator = await User.findById(req.user.id).select("name email phone").lean();
        
        await sendAdminEmail({
          subject: `⚠️ نزاع جديد - طلب #${order._id.toString().slice(-6).toUpperCase()}`,
          html: `
            <div dir="rtl" style="font-family: 'Tajawal', sans-serif; padding: 20px; background-color: #fef2f2; color: #991b1b;">
              <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 24px; padding: 30px; box-shadow: 0 10px 15px -3px rgba(0,0,0,0.1);">
                <div style="text-align: center; margin-bottom: 25px;">
                  <span style="background-color: #fee2e2; color: #ef4444; padding: 8px 20px; border-radius: 12px; font-weight: 900; font-size: 12px; letter-spacing: 1px;">تنبيه نزاع جديد</span>
                  <h2 style="margin-top: 15px; color: #0f172a; font-size: 24px; font-weight: 900;">تم فتح نزاع جديد يتطلب التدخل</h2>
                </div>

                <div style="background-color: #f1f5f9; border-radius: 20px; padding: 20px; margin-bottom: 25px;">
                  <div style="margin-bottom: 15px; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px;">
                    <span style="color: #64748b; font-size: 12px; font-weight: bold;">رقم الطلب:</span>
                    <span style="float: left; color: #0f172a; font-weight: 900;">#${order._id.toString().toUpperCase()}</span>
                  </div>
                  <div style="margin-bottom: 15px; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px;">
                    <span style="color: #64748b; font-size: 12px; font-weight: bold;">بواسطة:</span>
                    <span style="float: left; color: #0f172a; font-weight: 900;">${initiator?.name}</span>
                  </div>
                  <div style="margin-bottom: 15px; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px;">
                    <span style="color: #64748b; font-size: 12px; font-weight: bold;">السبب:</span>
                    <span style="float: left; color: #ef4444; font-weight: 900;">${req.body.reason}</span>
                  </div>
                </div>

                <div style="text-align: center;">
                  <a href="${process.env.FRONTEND_URL}/admin/escrow" style="display: inline-block; background-color: #ef4444; color: #ffffff; padding: 14px 30px; border-radius: 16px; text-decoration: none; font-weight: 900; font-size: 14px; box-shadow: 0 4px 6px -1px rgba(239, 68, 68, 0.2);">فتح لوحة التحكم</a>
                </div>
              </div>
            </div>
          `
        });
      } catch (emailErr) {
        console.error("Admin dispute email failed:", emailErr);
      }

      // إشعار للطرف الآخر وللإدارة
      const otherPartyId = order.buyer.toString() === req.user.id ? order.seller : order.buyer;
      await createNotification(req.app, {
        userId: otherPartyId,
        title: "تم فتح نزاع على طلب",
        body: `قام الطرف الآخر بفتح نزاع على الطلب #${order._id}. سيتم مراجعة الأمر من قبل الإدارة.`,
        type: "order",
        data: { orderId: order._id }
      });

      res.status(201).json(dispute);
    } catch (err) {
        console.error("Open dispute error:", err);
        res.status(500).json({ error: "حدث خطأ في الخادم." });
    }
  }
];
router.post("/:id/dispute", auth, ...secureOrderDispute);

// جلب طلبات المشتري
export async function readBuyerOrders(req, res) {
  try {
    const orders = await Order.find({
      buyer: req.user.id,
      orderType: { $ne: "store" },
      storeProfileId: null,
      isDeleted: { $ne: true }
    })
      .populate("ad", "title images price")
      .populate("seller", "name")
      .sort({ createdAt: -1 })
      .lean();
    res.json(orders);
  } catch {
    res.status(500).json({ error: "حدث خطأ في الخادم." });
  }
}
router.get("/buyer", auth, readBuyerOrders);

// جلب طلبات البائع
export async function readSellerOrders(req, res) {
  try {
    const orders = await Order.find({
      seller: req.user.id,
      orderType: { $ne: "store" },
      storeProfileId: null,
      isDeleted: { $ne: true }
    })
      .populate("ad", "title images price")
      .populate("buyer", "name")
      .sort({ createdAt: -1 })
      .lean();
    res.json(orders);
  } catch {
    res.status(500).json({ error: "حدث خطأ في الخادم." });
  }
}
router.get("/seller", auth, readSellerOrders);

// جلب تفاصيل طلب واحد
export async function readSecureOrder(req, res) {
  try {
    const order = await Order.findOne(marketplaceOrderFilter(req.params.id))
      .populate("ad", "title images price description")
      .populate("buyer", "name email phone")
      .populate("seller", "name email phone")
      .lean();
    
    if (!order) return res.status(404).json({ error: "الطلب غير موجود." });
    
    // التحقق من أن المستخدم طرف في الطلب أو مسؤول
    if (String(order.buyer?._id) !== req.user.id && String(order.seller?._id) !== req.user.id && req.user.role !== "admin") {
      return res.status(403).json({ error: "غير مسموح لك بعرض هذا الطلب." });
    }
    
    if (req.nativeAccount) order.reviewed = Boolean(await Review.exists({ orderId: order._id }));
    res.json(order);
  } catch {
    res.status(500).json({ error: "حدث خطأ في الخادم." });
  }
}
router.get("/:id", auth, validateParams(Joi.object({ id: Joi.string().length(24).hex().required() })), readSecureOrder);

export async function openSecureOrderConversation(req, res) {
  const order = await Order.findOne({ ...marketplaceOrderFilter(req.params.id), $or: [{ buyer: req.user.id }, { seller: req.user.id }] }).select("ad buyer seller").lean();
  if (!order?.ad) return res.status(404).json({ error: "الطلب غير موجود." });
  req.body = { adId: String(order.ad), participantId: String(String(order.buyer) === req.user.id ? order.seller : order.buyer) };
  return openAdConversation(req, res);
}

export async function requireSecureReviewOrder(req, res, next) {
  const order = await Order.exists({ ...marketplaceOrderFilter(req.params.id), buyer: req.user.id, status: { $in: ["DELIVERED", "COMPLETED"] } });
  if (!order) return res.status(404).json({ error: "لا يوجد طلب شراء مكتمل لهذا الحساب." });
  req.params.targetId = req.params.id;
  next();
}

export async function readSecureReceipt(req, res) {
  const filename = req.params.filename;
  if (!isSafePrivateFilename(filename) || !/\.(?:jpe?g|png|webp|pdf)$/i.test(filename)) return res.sendStatus(404);
  const stored = `receipts/${filename}`;
  const order = await Order.exists({ ...marketplaceOrderFilter(req.params.id), $and: [
    { $or: [{ buyer: req.user.id }, { seller: req.user.id }] },
    { $or: [{ "paymentDetails.payments.receiptImage": stored }, { "shippingDetails.shippingReceipt": stored }] },
  ] });
  if (!order) return res.sendStatus(404);
  return res.sendFile(filename, { root: receiptsDir, acceptRanges: false,
    headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } }, (error) => {
    if (error && !res.headersSent) res.sendStatus(404);
  });
}

export default router;
