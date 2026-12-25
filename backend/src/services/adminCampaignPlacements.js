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
  return ensureMissingAdministrativeCampaignPlacements(
    ADMIN_CAMPAIGN_PLACEMENTS.map(({ key }) => key)
  );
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

export async function updateAdministrativeCampaignPlacement(key, updates) {
  if (!key || !updates || typeof updates !== "object" || Object.keys(updates).length === 0) {
    throw new Error("A placement key and at least one update are required");
  }
  const definition = ADMIN_CAMPAIGN_PLACEMENTS.find((placement) => placement.key === key);
  if (!definition) throw new Error(`Unknown administrative campaign placement: ${key}`);

  const insertDefaults = { ...definition };
  for (const field of Object.keys(updates)) delete insertDefaults[field];

  return AdminCampaignPlacement.findOneAndUpdate(
    { key },
    { $set: updates, $setOnInsert: insertDefaults },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );
}
