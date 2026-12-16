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

export async function ensureMissingAdministrativeCampaignPlacements(keys) {
  if (!Array.isArray(keys) || keys.length === 0 || new Set(keys).size !== keys.length) {
    throw new Error("Unique placement keys are required");
  }
  const definitions = getAdministrativeCampaignPlacementDefinitions();
  const byKey = new Map(definitions.map((definition) => [definition.key, definition]));
  const placements = [];
  for (const key of keys) {
    const definition = byKey.get(key);
    if (!definition) throw new Error(`Unknown administrative campaign placement: ${key}`);
    const placement = await AdminCampaignPlacement.findOneAndUpdate(
      { key },
      { $setOnInsert: definition },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
    placements.push(placement);
  }
  return placements;
}
