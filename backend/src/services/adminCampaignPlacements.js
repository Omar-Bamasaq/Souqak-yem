import AdminCampaignPlacement from "../models/AdminCampaignPlacement.js";
import { ADMIN_CAMPAIGN_PLACEMENTS } from "../config/adminCampaigns.js";

export function getAdministrativeCampaignPlacementDefinitions() {
  return ADMIN_CAMPAIGN_PLACEMENTS.map((placement) => ({
    ...placement,
    allowedTypes: [...placement.allowedTypes]
  }));
}

export async function ensureAdministrativeCampaignPlacement(placement) {
  if (!placement?.key) throw new Error("Placement key is required");
  const result = await AdminCampaignPlacement.findOneAndUpdate(
    { key: placement.key },
    { $set: placement },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );
  return result;
}

export async function ensureDefaultAdministrativeCampaignPlacements() {
  const placements = [];
  for (const definition of getAdministrativeCampaignPlacementDefinitions()) {
    placements.push(await ensureAdministrativeCampaignPlacement(definition));
  }
  return placements;
}
