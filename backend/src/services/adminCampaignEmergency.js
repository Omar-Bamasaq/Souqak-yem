import mongoose from "mongoose";
import AdminCampaignEmergencyState from "../models/AdminCampaignEmergencyState.js";

export async function getAdministrativeCampaignEmergencyState() {
  return AdminCampaignEmergencyState.findOne({ key: "global" }).lean();
}

export async function isAdministrativeCampaignEmergencyActive() {
  return Boolean((await getAdministrativeCampaignEmergencyState())?.enabled);
}

export async function setAdministrativeCampaignEmergency({ enabled, actorId, reason, now = new Date() }) {
  if (!mongoose.isObjectIdOrHexString(actorId)) throw new Error("Invalid actor ID");
  if (typeof enabled !== "boolean") throw new Error("Emergency state must be boolean");
  if (enabled && (typeof reason !== "string" || reason.trim().length < 3 || reason.trim().length > 1_000)) {
    throw new Error("Emergency-stop reason must contain 3 to 1000 characters");
  }
  const actorObjectId = new mongoose.Types.ObjectId(actorId);
  return AdminCampaignEmergencyState.findOneAndUpdate(
    { key: "global" },
    {
      $set: {
        enabled,
        reason: enabled ? reason.trim() : null,
        ...(enabled
          ? { activatedAt: now, activatedBy: actorObjectId, deactivatedAt: null, deactivatedBy: null }
          : { deactivatedAt: now, deactivatedBy: actorObjectId })
      }
    },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  ).lean();
}
