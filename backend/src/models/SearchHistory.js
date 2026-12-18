import mongoose from "mongoose";

const SearchHistorySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  query: String,
  clickedAdId: { type: mongoose.Schema.Types.ObjectId, ref: "Ad" },
  timestamp: { type: Date, default: Date.now }
});

export default mongoose.models.SearchHistory || mongoose.model("SearchHistory", SearchHistorySchema);
