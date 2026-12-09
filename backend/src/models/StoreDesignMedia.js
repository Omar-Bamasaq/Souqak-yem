import mongoose from "mongoose";

const variants = new mongoose.Schema({
  full: { type: String, required: true },
  med: { type: String, required: true },
  thumb: { type: String, required: true }
}, { _id: false });

const schema = new mongoose.Schema({
  storeId: { type: mongoose.Schema.Types.ObjectId, ref: "StoreProfile", required: true },
  variants: { type: variants, required: true },
  name: { type: String, maxlength: 120, default: "" }
}, { timestamps: true, versionKey: false });

schema.index({ storeId: 1, _id: -1 });

export default mongoose.models.StoreDesignMedia || mongoose.model("StoreDesignMedia", schema);
