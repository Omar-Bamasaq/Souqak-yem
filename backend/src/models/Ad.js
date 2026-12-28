import mongoose from "mongoose";
import { softDeletePlugin } from "../lib/softDelete.js";

const AdSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    description: { type: String },
    price: { type: Number, required: true },
    currency: { type: String, enum: ["YER_ADEN", "YER_SANAA", "SAR", "USD"], default: "YER_ADEN" },
    categoryId: { type: mongoose.Schema.Types.ObjectId, ref: "Category", default: null, index: true },
    governorateId: { type: mongoose.Schema.Types.ObjectId, ref: "Governorate" },
    cityId: { type: mongoose.Schema.Types.ObjectId, ref: "City" },
    location: {
      type: {
        type: String,
        enum: ["Point"]
      },
      coordinates: {
        type: [Number]
      }
    },
    
    // Status & Visibility
    status: { 
      type: String, 
      enum: ["pending", "admin_draft", "approved", "rejected", "expired", "sold", "AVAILABLE", "SOLD", "archived", "deleted", "blocked", "reported"], 
      default: "pending",
      index: true
    },
    isVisible: { type: Boolean, default: true, index: true },
    publishedAt: { type: Date },
    scheduledPublishAt: { type: Date, index: true },
    adminManagement: {
      createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
      createdAt: { type: Date, default: null },
      publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
      publishedAt: { type: Date, default: null }
    },
    
    // Featured Status
    featured: { type: Boolean, default: false },
    featuredUntil: { type: Date },
    featuredAt: { type: Date },
    featuredExpiresAt: { type: Date },
    
    // Stats
    viewCount: { type: Number, default: 0 },
    contactsCount: { type: Number, default: 0 },
    
    // Sale Info
    sold: { type: Boolean, default: false, index: true },
    isAvailable: { type: Boolean, default: true },
    isAvailableForDelivery: { type: Boolean, default: false },
    inventoryEnabled: { type: Boolean, default: false },
    stockQuantity: {
      type: Number,
      min: 0,
      default: 0,
      validate: { validator: Number.isSafeInteger, message: "stockQuantity must be a non-negative integer" }
    },
    discountEnabled: { type: Boolean, default: false },
    discountType: { type: String, enum: ["percentage", "fixed"], default: "percentage" },
    discountValue: { type: Number, min: 0, default: 1 },
    soldAt: { type: Date },
    lastSoldReminderAt: { type: Date },
    soldReminderCount: { type: Number, default: 0 },
    lastFollowUpAt: { type: Date },
    followUpStatus: { type: String, enum: ["none", "sent", "responded"], default: "none" },
    
    // Archiving & Expiry
    isArchived: { type: Boolean, default: false, index: true },
    expiresAt: { type: Date },
    expireReminderSent: { type: Boolean, default: false },
    
    // Media & Ownership
    images: [{ type: String }],
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    storeProfileId: { type: mongoose.Schema.Types.ObjectId, ref: "StoreProfile", default: null, index: true },
    tags: [{ type: mongoose.Schema.Types.ObjectId, ref: "Tag" }],
    tagNames: [{ type: String }],
    
    // Contact Info
    contactInfo: {
      showPhone: { type: Boolean, default: false },
      phone: { type: String },
      showWhatsApp: { type: Boolean, default: false },
      whatsapp: { type: String }
    },
    
    // Details
    condition: { type: String, enum: ["new", "used", "like_new"], default: "used" },
    negotiable: { type: Boolean, default: false },
    priceOnContact: { type: Boolean, default: false },
    adType: { type: String, enum: ["sell", "order"], default: "sell", index: true },
    
    // Performance Tracking
    whatsappClicks: { type: Number, default: 0 },
    phoneClicks: { type: Number, default: 0 },
    
    // Welcome Promotion Fields
    isWelcomePromoted: { type: Boolean, default: false, index: true },
    welcomePromotionStartDate: { type: Date, default: null },
    welcomePromotionEndDate: { type: Date, default: null },
    freePromotionSummaryShown: { type: Boolean, default: false },
    promotionStats: {
      views: { type: Number, default: 0 },
      profileVisits: { type: Number, default: 0 },
      messages: { type: Number, default: 0 },
      phoneClicks: { type: Number, default: 0 },
      whatsappClicks: { type: Number, default: 0 },
      favorites: { type: Number, default: 0 }
    },



    // Buyer Information
    buyerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    buyerType: { type: String, enum: ["DIRECT", "SECURE"], default: null },
    directSaleTerms: { type: new mongoose.Schema({
      price: Number,
      currency: String,
      buyerId: mongoose.Schema.Types.ObjectId,
      buyerType: { type: String, default: null },
      conversationId: mongoose.Schema.Types.ObjectId,
      soldAt: Date
    }, { _id: false }), select: false },
    reviewId: { type: mongoose.Schema.Types.ObjectId, ref: "Review", default: null },

    // Soft Delete Fields (Phase 1)
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    deletedByUser: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    deleteReason: { type: String, default: null }
  },
  { timestamps: true }
);

AdSchema.index({ title: "text", description: "text", tagNames: "text" }, { default_language: "none", weights: { title: 10, tagNames: 5, description: 1 } });
AdSchema.index({ status: 1, governorateId: 1, cityId: 1, isVisible: 1, isArchived: 1, sold: 1, isDeleted: 1 });
AdSchema.index({ userId: 1, createdAt: -1 });
AdSchema.index({ storeProfileId: 1, userId: 1, createdAt: -1, _id: -1 });
AdSchema.index({ categoryId: 1, status: 1 });
AdSchema.index({ price: 1 });
AdSchema.index({ publishedAt: -1 });
AdSchema.index({ location: "2dsphere" });
AdSchema.index({ status: 1, createdAt: -1 }, { partialFilterExpression: { status: "approved", isArchived: false, sold: false, isDeleted: false } });
AdSchema.index({ tags: 1 });
AdSchema.index({ tagNames: 1 });
AdSchema.index({ sellerId: 1 }); // User mentioned seller index
AdSchema.index({ createdAt: 1 });
AdSchema.index({ soldAt: 1 });
AdSchema.index({ featured: -1, publishedAt: -1, createdAt: -1 });


AdSchema.plugin(softDeletePlugin);

export default mongoose.models.Ad || mongoose.model("Ad", AdSchema);
