import mongoose from "mongoose";
import { softDeletePlugin } from "../lib/softDelete.js";

const conversationSchema = new mongoose.Schema(
  {
    participants: [{ type: mongoose.Schema.Types.ObjectId, ref: "User", index: true }],
    type: { type: String, enum: ["DIRECT", "DISPUTE"], default: "DIRECT" },
    title: { type: String },
    disputeId: { type: mongoose.Schema.Types.ObjectId, ref: "Dispute", index: true },
    adId: { type: mongoose.Schema.Types.ObjectId, required: false, ref: "Ad", index: true },
    adModel: { type: String, enum: ["Ad"], default: "Ad" },
    mergedInto: { type: mongoose.Schema.Types.ObjectId, ref: "Conversation" },
    favoriteNotice: {
      text: { type: String },
      actorName: { type: String },
      createdAt: { type: Date }
    },
    lastMessage: { type: String },
    mutedFor: [{ type: mongoose.Schema.Types.ObjectId, ref: "User", index: true }],
    pinnedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User", index: true }],
    deletedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User", index: true }],
    isClosed: { type: Boolean, default: false },
    closedAt: { type: Date },
    directSale: {
      sellerId: { type: mongoose.Schema.Types.ObjectId, select: false },
      buyerId: { type: mongoose.Schema.Types.ObjectId, select: false },
      price: { type: Number, select: false },
      currency: { type: String, select: false },
      commissionId: { type: mongoose.Schema.Types.ObjectId, select: false }
    },

    isDeletedByAdmin: { type: Boolean, default: false, index: true },
    deletedByAdminAt: { type: Date, default: null },
    deletedByAdminId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    isPermanentlyDeleted: { type: Boolean, default: false }
  },
  { timestamps: true }
);

conversationSchema.index({ adId: 1, participants: 1 });
conversationSchema.index({ createdAt: 1 });
conversationSchema.index({ deletedByAdminAt: 1 });

export default mongoose.model("Conversation", conversationSchema);
