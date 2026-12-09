import mongoose from "mongoose";
import { storeDesignContract, STORE_DESIGN_HISTORY_LIMIT } from "../utils/storeDesignContract.js";

const schema = new mongoose.Schema({
  _id: { type: mongoose.Schema.Types.ObjectId, ref: "StoreProfile" },
  draft: { type: mongoose.Schema.Types.Mixed, required: true, select: false, validate: value => storeDesignContract.safeParse(value).success },
  draftRevision: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  legacyMedia: { type: Map, of: String, select: false, default: {} },
  legacyTemplateId: { type: String, select: false, default: null },
  visibleReleases: { type: [String], default: [], validate: value => value.length <= STORE_DESIGN_HISTORY_LIMIT + 1 }
}, { timestamps: true, versionKey: false, minimize: false });

export default mongoose.models.StoreDesign || mongoose.model("StoreDesign", schema);
