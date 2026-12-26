import { Router } from "express";
import mongoose from "mongoose";
import Ad from "../models/Ad.js";
import Order from "../models/Order.js";
import Follow from "../models/Follow.js";
import Wallet from "../models/Wallet.js";
import auth from "../middleware/auth.js";
import { requireRole } from "../middleware/roles.js";

const router = Router();

export async function readSellerAnalytics(req, res) {
  try {
    const sellerId = req.user.id;

    // 1. Ads Summary
    const adsStats = await Ad.aggregate([
      { $match: { userId: new mongoose.Types.ObjectId(sellerId) } },
      { $group: {
        _id: "$status",
        count: { $sum: 1 },
        totalViews: { $sum: "$viewCount" }
      }}
    ]);

    const adsBreakdown = {
      total: 0,
      approved: 0,
      pending: 0,
      rejected: 0,
      sold: 0,
      totalViews: 0
    };

    adsStats.forEach(stat => {
      adsBreakdown.total += stat.count;
      adsBreakdown.totalViews += stat.totalViews;
      if (stat._id === "approved") adsBreakdown.approved = stat.count;
      if (stat._id === "pending") adsBreakdown.pending = stat.count;
      if (stat._id === "rejected") adsBreakdown.rejected = stat.count;
    });
    
    // Count sold ads separately if status is not 'sold' but 'sold' field is true
    const soldCount = await Ad.countDocuments({ userId: sellerId, sold: true });
    adsBreakdown.sold = soldCount;

    // 2. Orders Summary & Revenue
    const ordersStats = await Order.aggregate([
      { $match: { seller: new mongoose.Types.ObjectId(sellerId) } },
      { $group: {
        _id: { status: "$status", currency: "$currency" },
        count: { $sum: 1 },
        revenue: { $sum: { $cond: [{ $eq: ["$status", "COMPLETED"] }, "$sellerAmount", 0] } },
        pendingRevenue: { $sum: { $cond: [{ $in: ["$status", ["PAID_CONFIRMED", "SHIPPED"]] }, "$sellerAmount", 0] } }
      }}
    ]);

    const ordersBreakdown = {
      total: 0,
      completed: 0,
      pending: 0, // Awaiting approval/payment
      escrow: 0, // Paid but not released
      delivered: 0, // Delivered but not completed
      cancelled: 0,
      revenue: 0,
      pendingRevenue: 0
    };

    const currencyTotals = new Map();
    ordersStats.forEach(stat => {
      const { status, currency } = stat._id;
      if (typeof currency === "string") {
        const currencyTotal = currencyTotals.get(currency) || { currency, revenue: 0, pendingRevenue: 0 };
        currencyTotal.revenue += stat.revenue;
        currencyTotal.pendingRevenue += stat.pendingRevenue;
        currencyTotals.set(currency, currencyTotal);
      }
      ordersBreakdown.total += stat.count;
      if (status === "COMPLETED") {
        ordersBreakdown.completed += stat.count;
        ordersBreakdown.revenue += stat.revenue;
      } else if (["PAID_CONFIRMED", "SHIPPED"].includes(status)) {
        ordersBreakdown.escrow += stat.count;
        ordersBreakdown.pendingRevenue += stat.pendingRevenue;
      } else if (status === "DELIVERED") {
        ordersBreakdown.delivered += stat.count;
      } else if (["PENDING_SELLER_APPROVAL", "AWAITING_PAYMENT", "AWAITING_PAYMENT_CONFIRMATION"].includes(status)) {
        ordersBreakdown.pending += stat.count;
      } else if (status === "CANCELLED") {
        ordersBreakdown.cancelled += stat.count;
      }
    });

    // 3. Followers
    const followerCount = await Follow.countDocuments({ sellerId });

    // 4. Wallet Info
    const wallet = await Wallet.findOne({ user: sellerId }).lean();

    // Get the most relevant balance:
    // 1. Prefer the one with actual money (availableBalance > 0)
    // 2. Otherwise prefer the currency used in the last completed order
    const lastOrder = await Order.findOne({ seller: sellerId, status: "COMPLETED" }).sort({ updatedAt: -1 }).lean();
    const preferredCurrency = lastOrder?.currency || "YER_ADEN";

    let selectedBalance = wallet?.balances?.find(b => b.availableBalance > 0) || 
                          wallet?.balances?.find(b => b.currency === preferredCurrency) ||
                          wallet?.balances?.find(b => b.currency === "YER_ADEN") || 
                          wallet?.balances?.find(b => b.currency === "YER") || 
                          wallet?.balances?.[0];

    res.json({
      ads: adsBreakdown,
      orders: { ...ordersBreakdown, currencyTotals: [...currencyTotals.values()] },
      followers: followerCount,
      wallet: {
        availableBalance: selectedBalance?.availableBalance || 0,
        pendingBalance: selectedBalance?.pendingBalance || 0,
        currency: selectedBalance?.currency || preferredCurrency,
        allBalances: wallet?.balances || []
      }
    });
  } catch (error) {
    console.error("Seller analytics error:", error);
    res.status(500).json({ error: "Server error" });
  }
}
router.get("/overview", auth, requireRole(["seller", "user", "admin"]), readSellerAnalytics);

export default router;
