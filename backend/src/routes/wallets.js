import { Router } from "express";
import { unlink } from "node:fs/promises";
import auth from "../middleware/auth.js";
import { requireRole } from "../middleware/roles.js";
import { getOrCreateWallet } from "../services/walletService.js";
import { submitWalletWithdrawal } from "../services/walletWithdrawal.js";
import Transaction from "../models/Transaction.js";
import Withdrawal from "../models/Withdrawal.js";
import { createAdminNotification, createNotification } from "../services/notificationService.js";
import { uploadIdDoc } from "../middleware/upload.js";
import User from "../models/User.js";
import { sendAdminEmail } from "../utils/sendEmail.js";

const router = Router();

export async function readWalletBalance(req, res) {
  try {
    const wallet = await getOrCreateWallet(req.user.id);
    res.json(wallet);
  } catch {
    res.status(500).json({ error: "حدث خطأ في الخادم." });
  }
}
router.get("/me", auth, readWalletBalance);

// عرض تاريخ العمليات
export async function readWalletTransactions(req, res) {
  try {
    const transactions = await Transaction.find({ user: req.user.id, isDeleted: { $ne: true } })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json(transactions);
  } catch {
    res.status(500).json({ error: "حدث خطأ في الخادم." });
  }
}
router.get("/transactions", auth, readWalletTransactions);

// طلب سحب رصيد (Seller)
export const withdrawalMiddleware = [requireRole(["seller", "user"]), uploadIdDoc.single("identityImage")];

export async function requestWithdrawal(req, res, { requireKey = false } = {}) {
    let keepUpload = false;
    try {
      const { amount, currency, phoneNumber, receiptType } = req.body ?? {};
      const key = req.get("Idempotency-Key") ?? req.body?.idempotencyKey;
      if (requireKey && !key) return res.status(400).json({ error: "مفتاح منع تكرار السحب مطلوب." });
      const result = await submitWalletWithdrawal(req.user.id, req.body ?? {}, key, req.file);
      keepUpload = result.keepUpload;
      if (result.error) return res.status(result.status ?? 400).json({ error: result.error });
      const { withdrawal, repeated } = result;
      const numAmount = withdrawal.amount;
      const reply = () => {
        const { requestFingerprint, ...publicWithdrawal } = withdrawal.toObject();
        return res.status(repeated ? 200 : 201).json({ ...publicWithdrawal, requestedAmount: amount,
          fee: withdrawal.feeAmount, finalAmount: withdrawal.finalAmount });
      };
      if (repeated) return reply();

      await createNotification(req.app, {
        userId: req.user.id,
        title: "طلب سحب رصيد",
        body: `تم استلام طلب السحب الخاص بك بمبلغ ${numAmount.toLocaleString()} ${currency}. سيتم التحقق منه خلال 24 ساعة.`,
        type: "wallet",
        data: { withdrawalId: withdrawal._id }
      }).catch((error) => console.error("Withdrawal notification failed:", error));

      // إشعار لحظي للأدمن
      try {
        const user = await User.findById(req.user.id).select("name").lean();
        await createAdminNotification(req.app, {
          type: "withdrawal",
          title: "طلب سحب جديد",
          message: `قام المستخدم ${user?.name || "غير معروف"} بطلب سحب مبلغ ${amount} ${currency}`,
          link: "/admin/escrow",
          data: { withdrawalId: withdrawal._id, amount, currency }
        });

      } catch (notifErr) {
        console.error("Admin withdrawal notification failed:", notifErr);
      }

      // إرسال إيميل للأدمن
      try {
        const user = await User.findById(req.user.id).select("name email phone").lean();
        const formattedAmount = `${numAmount.toLocaleString()} ${currency}`;
        
        await sendAdminEmail({
          subject: `💳 طلب سحب جديد - ${user?.name}`,
          html: `
            <div dir="rtl" style="font-family: 'Tajawal', sans-serif; padding: 20px; background-color: #f8fafc; color: #1e293b;">
              <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 24px; padding: 30px; box-shadow: 0 10px 15px -3px rgba(0,0,0,0.1);">
                <div style="text-align: center; margin-bottom: 25px;">
                  <span style="background-color: #fee2e2; color: #ef4444; padding: 8px 20px; border-radius: 12px; font-weight: 900; font-size: 12px; letter-spacing: 1px;">إشعار سحب جديد</span>
                  <h2 style="margin-top: 15px; color: #0f172a; font-size: 24px; font-weight: 900;">وصل طلب سحب جديد للمراجعة</h2>
                </div>

                <div style="background-color: #f1f5f9; border-radius: 20px; padding: 20px; margin-bottom: 25px;">
                  <div style="margin-bottom: 15px; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px;">
                    <span style="color: #64748b; font-size: 12px; font-weight: bold;">المستخدم:</span>
                    <span style="float: left; color: #0f172a; font-weight: 900;">${user?.name}</span>
                  </div>
                  <div style="margin-bottom: 15px; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px;">
                    <span style="color: #64748b; font-size: 12px; font-weight: bold;">هاتف التواصل:</span>
                    <span style="float: left; color: #2563eb; font-weight: 900;">${phoneNumber}</span>
                  </div>
                  <div style="margin-bottom: 15px; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px;">
                    <span style="color: #64748b; font-size: 12px; font-weight: bold;">طريقة الاستلام:</span>
                    <span style="float: left; color: #0f172a; font-weight: 900;">${receiptType === 'bank_account' ? 'حساب بنكي' : 'حوالة صرافة'}</span>
                  </div>
                  <div style="margin-bottom: 5px;">
                    <span style="color: #64748b; font-size: 12px; font-weight: bold;">المبلغ المطلوب:</span>
                    <span style="float: left; color: #ef4444; font-weight: 900; font-size: 18px;">${formattedAmount}</span>
                  </div>
                </div>

                <div style="text-align: center;">
                  <a href="${process.env.FRONTEND_URL}/admin/escrow" style="display: inline-block; background-color: #2563eb; color: #ffffff; padding: 14px 30px; border-radius: 16px; text-decoration: none; font-weight: 900; font-size: 14px; box-shadow: 0 4px 6px -1px rgba(37, 99, 235, 0.2);">فتح لوحة التحكم</a>
                </div>
              </div>
            </div>
          `
        });
      } catch (emailErr) {
        console.error("Admin withdrawal email failed:", emailErr);
      }

      return reply();
    } catch (err) {
      if (err.hasErrorLabel?.("UnknownTransactionCommitResult")) keepUpload = true;
      console.error("Withdraw error:", err);
      return res.status(500).json({ error: "تعذر إكمال طلب السحب." });
    } finally {
      if (!keepUpload && req.file?.path) await unlink(req.file.path).catch((error) => {
        if (error.code !== "ENOENT") console.error("Withdrawal upload cleanup failed:", error);
      });
    }
}
router.post("/withdraw", auth, ...withdrawalMiddleware, requestWithdrawal);

export async function readWithdrawals(req, res) {
  try {
    const withdrawals = await Withdrawal.find({ user: req.user.id, isDeleted: { $ne: true } })
      .sort({ createdAt: -1 })
      .lean();
    res.json(withdrawals);
  } catch {
    res.status(500).json({ error: "حدث خطأ في الخادم." });
  }
}
router.get("/withdrawals", auth, readWithdrawals);

export default router;
