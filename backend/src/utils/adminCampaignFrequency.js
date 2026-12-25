import { getAdministrativeCampaignPeriodKey, isSupportedCampaignTimezone } from "./adminCampaignSchedule.js";

export const ADMIN_CAMPAIGN_FREQUENCY_MODES = Object.freeze([
  "always",
  "once",
  "once_per_revision",
  "once_per_app_version",
  "per_session",
  "daily",
  "weekly",
  "custom_window",
  "cooldown"
]);

export function validateAdministrativeCampaignFrequency(frequency = {}) {
  if (!frequency || typeof frequency !== "object" || Array.isArray(frequency)) {
    return "Campaign frequency must be an object";
  }
  if (!ADMIN_CAMPAIGN_FREQUENCY_MODES.includes(frequency.mode || "always")) {
    return "Unsupported campaign frequency mode";
  }
  if (frequency.maxCount !== undefined
    && (!Number.isInteger(frequency.maxCount) || frequency.maxCount < 1 || frequency.maxCount > 50)) {
    return "Campaign frequency count must be between 1 and 50";
  }
  if (frequency.windowMinutes !== undefined
    && (!Number.isInteger(frequency.windowMinutes) || frequency.windowMinutes < 5 || frequency.windowMinutes > 525_600)) {
    return "Campaign frequency window must be between 5 minutes and one year";
  }
  if (frequency.cooldownMinutes !== undefined
    && (!Number.isInteger(frequency.cooldownMinutes) || frequency.cooldownMinutes < 5 || frequency.cooldownMinutes > 525_600)) {
    return "Campaign cooldown must be between 5 minutes and one year";
  }
  if (frequency.hideAfterDismissal !== undefined && typeof frequency.hideAfterDismissal !== "boolean") {
    return "Dismissal behavior must be true or false";
  }
  return null;
}

export function getAdministrativeCampaignFrequencyBucket({
  frequency = { mode: "always" },
  campaignId,
  revisionId,
  appVersion,
  sessionHash,
  now = new Date(),
  timezone = "Asia/Aden"
}) {
  const mode = frequency.mode || "always";
  const maxCount = frequency.maxCount || 1;
  if (mode === "always") return { mode, periodKey: "all", maxCount, cooldownMs: 0 };
  if (mode === "once") return { mode, periodKey: "all", maxCount: 1, cooldownMs: 0 };
  if (mode === "once_per_revision") {
    return { mode, periodKey: String(revisionId), maxCount: 1, cooldownMs: 0 };
  }
  if (mode === "once_per_app_version") {
    if (!appVersion) return null;
    return { mode, periodKey: appVersion, maxCount: 1, cooldownMs: 0 };
  }
  if (mode === "per_session") {
    if (!sessionHash) return null;
    return { mode, periodKey: sessionHash, maxCount, cooldownMs: 0 };
  }
  if (mode === "daily" || mode === "weekly") {
    if (!isSupportedCampaignTimezone(timezone)) return null;
    return {
      mode,
      periodKey: getAdministrativeCampaignPeriodKey(mode, now, timezone),
      maxCount,
      cooldownMs: 0
    };
  }
  if (mode === "custom_window") {
    const windowMs = (frequency.windowMinutes || 60) * 60_000;
    return {
      mode,
      periodKey: String(Math.floor(now.getTime() / windowMs)),
      maxCount,
      cooldownMs: 0
    };
  }
  if (mode === "cooldown") {
    return {
      mode,
      periodKey: "rolling",
      maxCount: 1,
      cooldownMs: (frequency.cooldownMinutes || 60) * 60_000
    };
  }
  return null;
}
