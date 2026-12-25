import crypto from "crypto";
import AdminCampaignEvent from "../models/AdminCampaignEvent.js";
import { administrativeCampaignUserSubjectHash } from "./adminCampaignTokens.js";

export const ADMIN_CAMPAIGN_CONVERSION_WINDOW_MS = 7 * 24 * 60 * 60_000;

export async function recordAdministrativeCampaignConversion({
  userId,
  source,
  sourceId,
  now = new Date(),
  windowMs = ADMIN_CAMPAIGN_CONVERSION_WINDOW_MS
}) {
  if (!userId || !source || !sourceId) return { recorded: false, reason: "missing_conversion_context" };
  if (!["phone_registration", "store_activation", "verification_approval"].includes(source)) {
    return { recorded: false, reason: "unsupported_conversion_source" };
  }
  const subjectHash = administrativeCampaignUserSubjectHash(userId);
  if (!subjectHash) return { recorded: false, reason: "invalid_conversion_subject" };

  const conversionKey = `conversion:${source}:${String(sourceId)}`;
  const prior = await AdminCampaignEvent.findOne({ conversionKey }).select("_id").lean();
  if (prior) return { recorded: false, duplicate: true, reason: "duplicate_conversion" };

  const click = await AdminCampaignEvent.findOne({
    eventType: { $in: ["click", "push_click"] },
    subjectHash,
    occurredAt: { $gte: new Date(now.getTime() - windowMs), $lte: now }
  })
    .sort({ occurredAt: -1 })
    .lean();
  if (!click) return { recorded: false, reason: "no_eligible_click" };

  const eventId = `conversion-${crypto.randomBytes(18).toString("hex")}`;
  try {
    const event = await AdminCampaignEvent.create({
      eventId,
      campaignId: click.campaignId,
      revisionId: click.revisionId,
      placementKey: click.placementKey,
      eventType: "conversion",
      subjectHash,
      sessionHash: click.sessionHash,
      platform: click.platform,
      appVersion: click.appVersion,
      categoryId: click.categoryId,
      cityId: click.cityId,
      governorateId: click.governorateId,
      occurredAt: now,
      requestId: null,
      dedupeKey: `conversion:${source}:${String(sourceId)}:${String(click.campaignId)}:${String(click.revisionId)}`,
      conversionSource: source,
      conversionSourceId: sourceId,
      experimentId: click.experimentId || null,
      experimentRevisionId: click.experimentRevisionId || null,
      experimentVariant: click.experimentVariant || null,
      conversionKey
    });
    return { recorded: true, eventId: event.eventId, campaignId: String(click.campaignId), revisionId: String(click.revisionId) };
  } catch (error) {
    if (error?.code === 11000) return { recorded: false, duplicate: true, reason: "duplicate_conversion" };
    throw error;
  }
}

export async function recordAdministrativeCampaignConversionSafely(context) {
  try {
    return await recordAdministrativeCampaignConversion(context);
  } catch (error) {
    console.error("Administrative campaign conversion recording failed", {
      source: context?.source || "unknown",
      error
    });
    return { recorded: false, reason: "analytics_recording_failed" };
  }
}
