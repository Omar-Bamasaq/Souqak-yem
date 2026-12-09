import mongoose from "mongoose";
import { storeDesignContract } from "../utils/storeDesignContract.js";

const schema = new mongoose.Schema({
  _id: { type: String, required: true },
  storeId: { type: mongoose.Schema.Types.ObjectId, ref: "StoreProfile", required: true },
  design: { type: mongoose.Schema.Types.Mixed, required: true, validate: value => storeDesignContract.safeParse(value).success },
  legacyMedia: { type: Map, of: String, default: {} },
  mediaIds: [{ type: String }],
  productIds: [{ type: String }],
  requestFingerprint: { type: String, required: true },
  draftRevision: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  restoredFrom: { type: String, default: null }
}, { timestamps: { createdAt: true, updatedAt: false }, versionKey: false, minimize: false });

export default mongoose.models.StoreDesignRelease || mongoose.model("StoreDesignRelease", schema);
