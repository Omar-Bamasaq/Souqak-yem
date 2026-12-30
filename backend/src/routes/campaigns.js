import { randomUUID } from "node:crypto";
import { Router } from "express";
import path from "node:path";
import fs from "node:fs";
import Joi from "joi";
import optionalAuth from "../middleware/optionalAuth.js";
import auth from "../middleware/auth.js";
import rateLimit from "../middleware/rateLimit.js";
import { validateBody, validateParams } from "../middleware/validate.js";
import AdminCampaign from "../models/AdminCampaign.js";
import AdminCampaignRevision from "../models/AdminCampaignRevision.js";
import AdminCampaignPlacement from "../models/AdminCampaignPlacement.js";
import AdminCampaignDeliveryReservation from "../models/AdminCampaignDeliveryReservation.js";
import AdminCampaignMedia from "../models/AdminCampaignMedia.js";
import { campaignMediaDirectory } from "../config/uploadPaths.js";
import { getAdministrativeCampaignPlacementDefinitions } from "../services/adminCampaignPlacements.js";
import { findEligibleAdministrativeCampaigns } from "../services/adminCampaignEligibility.js";
import { isAdministrativeCampaignEmergencyActive } from "../services/adminCampaignEmergency.js";
import {
  ADMIN_CAMPAIGN_ELIGIBILITY_TOKEN_TTL_MS,
  administrativeCampaignPageViewHash,
  createAdministrativeCampaignIdentity,
  createAdministrativeCampaignEligibilityToken,
  verifyAdministrativeCampaignEligibilityToken
} from "../services/adminCampaignTokens.js";
import {
  getAdministrativeCampaignAttentionSettings,
  recordAdministrativeCampaignDeliveryEvent,
  reserveAdministrativeCampaignDelivery
} from "../services/adminCampaignAttention.js";
import { recordAdministrativeCampaignPushClick } from "../services/adminCampaignPush.js";

const router = Router();
export const nativeAdministrativeCampaigns = Router();
const nativeOnly = (req, res, next) => req.body?.platform === "native" && req.body?.sessionId ? next() : res.sendStatus(400);
const objectId = Joi.string().hex().length(24);
const nativeIdentityId = Joi.string().trim().min(16).max(128).pattern(/^[A-Za-z0-9_-]+$/);
const appVersion = Joi.string().trim().max(64).pattern(/^[0-9]+(?:\.[0-9]+){0,3}(?:[-+][A-Za-z0-9.-]+)?$/);
const eligibleSchema = Joi.object({
  placementKey: Joi.string().trim().lowercase().max(120).pattern(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/).required(),
  platform: Joi.string().valid("web", "native").required(),
  appVersion: appVersion.required(),
  categoryId: objectId.allow(null),
  cityId: objectId.allow(null),
  governorateId: objectId.allow(null),
  os: Joi.string().valid("android", "ios").when("platform", {
    is: "native",
    then: Joi.optional(),
    otherwise: Joi.forbidden()
  }),
  pageViewId: Joi.string().trim().min(16).max(128).pattern(/^[A-Za-z0-9_-]+$/).required(),
  sessionId: nativeIdentityId.allow(null),
  installationId: nativeIdentityId.when("platform", { is: "native", otherwise: Joi.forbidden() })
});

async function publicCampaign(candidate, placementKey, token, expiresAt) {
  const { campaign, revision } = candidate;
  const mediaId = revision.content?.imageMediaId
    ? String(revision.content.imageMediaId)
    : null;
  let media = null;
  if (mediaId) {
    media = await AdminCampaignMedia.findOne({
      _id: mediaId,
      status: "ready"
    }).lean();
  }
  return {
    id: String(campaign._id),
    revisionId: String(revision._id),
    placementKey,
    type: campaign.type,
    priority: campaign.priority,
    content: {
      title: revision.content.title,
      description: revision.content.description,
      icon: revision.content.icon,
      eyebrow: revision.content.eyebrow || "",
      detailHeading: revision.content.detailHeading || "",
      detailPoints: revision.content.detailPoints || [],
      illustration: revision.content.illustration || null,
      altText: media?.altText || revision.content.title
    },
    media: media ? {
      id: mediaId,
      width: media.width,
      height: media.height,
      urls: {
        small: `/api/campaigns/media/${mediaId}/small`,
        medium: `/api/campaigns/media/${mediaId}/medium`,
        large: `/api/campaigns/media/${mediaId}/large`,
        original: `/api/campaigns/media/${mediaId}/original`
      }
    } : null,
    design: revision.design,
    cta: revision.cta,
    links: revision.links,
    endsAt: campaign.endAt,
    eligibilityToken: token,
    eligibilityExpiresAt: expiresAt
  };
}

function eventError(res, error) {
  const message = error?.message || "Campaign event could not be recorded";
  if (error?.code === 11000) {
    return res.status(409).json({
      error: "Event ID is already used by another campaign event",
      code: "EVENT_ID_CONFLICT"
    });
  }
  const invalid = /token|expired|invalid|mismatch|reservation|not available|not eligible|must be shown/i.test(message);
  return res.status(invalid ? 403 : 500).json({
    error: invalid ? "Campaign event eligibility is invalid" : "Campaign event could not be recorded",
    code: invalid ? "EVENT_ELIGIBILITY_INVALID" : "INTERNAL_ERROR"
  });
}

router.use(optionalAuth);
router.use(rateLimit({
  windowMs: 60_000,
  max: 60,
  message: "لقد تجاوزت الحد المسموح به لطلبات الحملات."
}));

router.get("/config", async (_req, res) => {
  try {
    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      apiVersion: 1,
      placements: getAdministrativeCampaignPlacementDefinitions(),
      supportedPlatforms: ["web", "native"],
      supportedFeatures: ["experiments", "sequences", "web_push", "native_push"],
      supportedEventTypes: ["impression", "click", "close", "dismiss", "error", "suppressed"],
      serverRecordedEventTypes: ["unique_view", "conversion", "push_click"],
      emergencyStopped: await isAdministrativeCampaignEmergencyActive(),
      deferred: []
    });
  } catch (error) {
    console.error("Administrative campaign config failed:", error);
    res.status(500).json({ error: "Campaign configuration is currently unavailable", code: "CAMPAIGN_CONFIG_FAILED" });
  }
});

router.get(
  "/media/:id/:variant",
  validateParams(Joi.object({
    id: objectId.required(),
    variant: Joi.string().valid("original", "small", "medium", "large").required()
  })),
  async (req, res) => {
    try {
      const media = await AdminCampaignMedia.findOne({
        _id: req.params.id,
        status: "ready"
      }).lean();
      const filename = media?.variants?.[req.params.variant] || media?.variants?.original;
      if (!media || !filename) return res.status(404).json({ error: "Campaign media is unavailable", code: "CAMPAIGN_MEDIA_NOT_FOUND" });
      const directory = path.resolve(campaignMediaDirectory);
      const filePath = path.resolve(directory, filename);
      if (!filePath.startsWith(`${directory}${path.sep}`)) {
        return res.status(400).json({ error: "Invalid campaign media path", code: "CAMPAIGN_MEDIA_PATH_INVALID" });
      }
      if (!fs.existsSync(filePath)) return res.status(404).json({ error: "Campaign media file is unavailable", code: "CAMPAIGN_MEDIA_FILE_NOT_FOUND" });
      res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=3600");
      return res.sendFile(filePath);
    } catch (error) {
      return res.status(500).json({ error: "Campaign media could not be loaded", code: "CAMPAIGN_MEDIA_FAILED" });
    }
  }
);

async function readEligibility(req, res) {
  try {
    if (["push.web", "push.native"].includes(req.body.placementKey)) {
      res.setHeader("Cache-Control", "private, no-store");
      return res.json({ campaigns: [], placement: null, emergencyStopped: false });
    }
    if (await isAdministrativeCampaignEmergencyActive()) {
      return res.json({ campaigns: [], emergencyStopped: true });
    }
    const identity = createAdministrativeCampaignIdentity(req, res, {
      platform: req.body.platform,
      sessionId: req.body.sessionId,
      installationId: req.body.installationId
    });
    const pageViewKey = administrativeCampaignPageViewHash(req.body.pageViewId);
    const { placement, campaigns: candidates } = await findEligibleAdministrativeCampaigns({
      placementKey: req.body.placementKey,
      platform: req.body.platform,
      authenticated: Boolean(req.user),
      userId: req.user?.id || null,
      categoryId: req.body.categoryId || null,
      cityId: req.body.cityId || null,
      governorateId: req.body.governorateId || null,
      os: req.body.os || null,
      appVersion: req.body.appVersion,
      subjectHash: identity.subjectHash
    });
    if (!placement) {
      res.setHeader("Cache-Control", "private, no-store");
      return res.json({ campaigns: [], placement: null, emergencyStopped: false });
    }
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ADMIN_CAMPAIGN_ELIGIBILITY_TOKEN_TTL_MS);
    const settings = await getAdministrativeCampaignAttentionSettings();
    const deliveryLimit = placement.layout === "carousel" ? 10 : placement.maxPerPage;
    const campaigns = [];
    for (const candidate of candidates) {
      if (campaigns.length >= deliveryLimit) break;
      const reservation = await reserveAdministrativeCampaignDelivery({
        campaign: candidate.campaign,
        revision: candidate.revision,
        placement,
        identity,
        pageViewKey,
        appVersion: req.body.appVersion,
        experiment: candidate.experiment,
        sequence: candidate.sequence,
        now,
        settings
      });
      if (!reservation) continue;
      const token = createAdministrativeCampaignEligibilityToken({
        campaignId: candidate.campaign._id,
        revisionId: candidate.revision._id,
        reservationId: reservation.reservationId,
        placementKey: req.body.placementKey,
        platform: req.body.platform,
        appVersion: req.body.appVersion,
        os: req.body.os,
        subjectHash: identity.subjectHash,
        sessionHash: identity.sessionHash,
        categoryId: req.body.categoryId || null,
        cityId: req.body.cityId || null,
        governorateId: req.body.governorateId || null,
        pageViewKey,
        authenticated: Boolean(req.user),
        experimentId: candidate.experiment?.id || null,
        experimentRevisionId: candidate.experiment?.revisionId || null,
        experimentVariant: candidate.experiment?.variantKey || null,
        sequenceEnrollmentId: candidate.sequence?.enrollmentId || null,
        sequenceStepKey: candidate.sequence?.stepKey || null,
        now
      });
      campaigns.push(await publicCampaign(candidate, req.body.placementKey, token, reservation.expiresAt || expiresAt));
    }
    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      campaigns,
      placement: { layout: placement.layout, maxPerPage: placement.maxPerPage },
      emergencyStopped: false
    });
  } catch (error) {
    console.error("Administrative campaign eligibility failed:", error);
    res.status(500).json({ error: "Campaign eligibility is currently unavailable", code: "CAMPAIGN_ELIGIBILITY_FAILED" });
  }
}

router.post("/eligible", validateBody(eligibleSchema), readEligibility);
nativeAdministrativeCampaigns.get("/session", (_req, res) => res.json({ id: randomUUID() }));
nativeAdministrativeCampaigns.post("/eligible", validateBody(eligibleSchema), nativeOnly, readEligibility);

const eventValidation = [
  validateParams(Joi.object({ id: objectId.required() })),
  validateBody(Joi.object({
    eligibilityToken: Joi.string().max(4_096).required(),
    eventId: Joi.string().max(128).pattern(/^[A-Za-z0-9_-]+$/).required(),
    eventType: Joi.string().valid(
      "impression",
      "click",
      "close",
      "dismiss",
      "error",
      "suppressed"
    ).required(),
    categoryId: objectId.allow(null),
    sessionId: nativeIdentityId.allow(null),
    installationId: nativeIdentityId,
    requestId: Joi.string().max(128).pattern(/^[A-Za-z0-9_-]+$/).allow(null)
  }))
];
async function writeEvent(req, res) {
    try {
      const payload = verifyAdministrativeCampaignEligibilityToken(req.body.eligibilityToken);
      if (req.nativeCampaign && (payload.platform !== "native" || !req.body.sessionId)) throw new Error("Invalid Native campaign event");
      if (payload.campaignId !== req.params.id) throw new Error("Token campaign mismatch");
      const identity = createAdministrativeCampaignIdentity(req, res, {
        platform: payload.platform,
        sessionId: req.body.sessionId,
        installationId: req.body.installationId
      });
      if (payload.subjectHash !== identity.subjectHash) {
        throw new Error("Token subject mismatch");
      }
      if (payload.platform === "native" && payload.sessionHash !== identity.sessionHash) throw new Error("Token session mismatch");
      if (payload.authenticated !== Boolean(req.user)) throw new Error("Token authentication mismatch");
      if (payload.categoryId !== (req.body.categoryId || null)) throw new Error("Token category mismatch");

      if (await isAdministrativeCampaignEmergencyActive()) {
        throw new Error("Administrative campaigns are emergency-stopped");
      }
      const campaign = await AdminCampaign.findById(req.params.id).lean();
      const revision = await AdminCampaignRevision.findById(payload.revisionId).lean();
      const placement = await AdminCampaignPlacement.findOne({
        key: payload.placementKey,
        enabled: true
      }).lean();
      if (!campaign || !revision || !placement) throw new Error("Campaign is no longer available");
      const reservation = await AdminCampaignDeliveryReservation.findOne({
        reservationId: payload.reservationId,
        campaignId: campaign._id,
        revisionId: revision._id,
        subjectKey: payload.subjectHash,
        status: { $in: ["pending", "shown"] }
      }).lean();
      if (!reservation) throw new Error("Campaign delivery reservation is unavailable");
      if (String(reservation.experimentId || "") !== String(payload.experimentId || "")
        || String(reservation.experimentRevisionId || "") !== String(payload.experimentRevisionId || "")
        || String(reservation.experimentVariant || "") !== String(payload.experimentVariant || "")
        || String(reservation.sequenceEnrollmentId || "") !== String(payload.sequenceEnrollmentId || "")
        || String(reservation.sequenceStepKey || "") !== String(payload.sequenceStepKey || "")) {
        throw new Error("Campaign delivery assignment mismatch");
      }
      const { campaigns: eligibleCandidates } = await findEligibleAdministrativeCampaigns({
        placementKey: payload.placementKey,
        platform: payload.platform,
        authenticated: payload.authenticated,
        userId: req.user?.id || null,
        categoryId: payload.categoryId,
        cityId: payload.cityId,
        governorateId: payload.governorateId,
        appVersion: payload.appVersion,
        os: payload.os,
        subjectHash: payload.subjectHash
      });
      if (!eligibleCandidates.some((candidate) =>
        String(candidate.campaign._id) === String(campaign?._id)
        && String(candidate.revision._id) === String(revision?._id))) {
        throw new Error("Campaign is no longer eligible");
      }

      const { event, duplicate } = await recordAdministrativeCampaignDeliveryEvent({
        reservation,
        hideAfterDismissal: revision.frequency?.hideAfterDismissal === true,
        event: {
          eventId: req.body.eventId,
          campaignId: campaign._id,
          revisionId: revision._id,
          placementKey: payload.placementKey,
          eventType: req.body.eventType,
          subjectHash: payload.subjectHash,
          sessionHash: payload.sessionHash,
          platform: payload.platform,
          appVersion: payload.appVersion,
          categoryId: payload.categoryId,
          cityId: payload.cityId,
          requestId: req.body.requestId || req.id || null
        }
      });
      return res.status(duplicate ? 200 : 201).json({ ok: true, eventId: event.eventId, duplicate });
    } catch (error) {
      eventError(res, error);
    }
}
router.post("/:id/events", ...eventValidation, writeEvent);
nativeAdministrativeCampaigns.post("/:id/events", ...eventValidation, writeEvent);

router.post(
  "/push-click",
  auth,
  validateBody(Joi.object({ jobId: objectId.required() })),
  async (req, res) => {
    try {
      const result = await recordAdministrativeCampaignPushClick({
        jobId: req.body.jobId,
        userId: req.user.id
      });
      return res.status(result.recorded ? 201 : 200).json({ ok: true, recorded: result.recorded });
    } catch (error) {
      console.error("Administrative campaign push click could not be recorded", { name: error?.name || "Error" });
      return res.status(500).json({ error: "تعذر تسجيل نقرة إشعار الحملة." });
    }
  }
);

export default router;
