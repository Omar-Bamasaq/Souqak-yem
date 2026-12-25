import { Router } from "express";
import Joi from "joi";
import auth from "../middleware/auth.js";
import { requireRole } from "../middleware/roles.js";
import rateLimit from "../middleware/rateLimit.js";
import { validateBody, validateParams, validateQuery } from "../middleware/validate.js";
import { requireAdminCampaignPermission } from "../middleware/adminCampaignPermissions.js";
import AdminAuditLog from "../models/AdminAuditLog.js";
import AdminCampaign from "../models/AdminCampaign.js";
import AdminCampaignPlacement from "../models/AdminCampaignPlacement.js";
import AdminCampaignRevision from "../models/AdminCampaignRevision.js";
import {
  ADMIN_CAMPAIGN_ILLUSTRATIONS,
  ADMIN_CAMPAIGN_STATUSES,
  ADMIN_CAMPAIGN_TYPES,
  ADMIN_CAMPAIGN_PLACEMENTS
} from "../config/adminCampaigns.js";
import {
  createAdministrativeCampaignDraft,
  duplicateAdministrativeCampaign,
  getAdministrativeCampaignSummary,
  getAdministrativeCampaign,
  getAdministrativeCampaignPreview,
  listAdministrativeCampaignRevisions,
  listAdministrativeCampaigns,
  updateAdministrativeCampaignDraft
} from "../services/adminCampaignAdmin.js";
import {
  createAdministrativeCampaignRevision,
  publishAdministrativeCampaignRevision,
  restoreAdministrativeCampaignRevision,
  updateAdministrativeCampaignDraftRevision
} from "../services/adminCampaignRevisions.js";
import {
  resumeAdministrativeCampaign,
  transitionAdministrativeCampaign,
  stopAdministrativeCampaignEmergency
} from "../services/adminCampaignLifecycle.js";
import {
  ensureDefaultAdministrativeCampaignPlacements,
  updateAdministrativeCampaignPlacement
} from "../services/adminCampaignPlacements.js";
import {
  getAdministrativeCampaignEmergencyState,
  setAdministrativeCampaignEmergency
} from "../services/adminCampaignEmergency.js";
import {
  getAdministrativeCampaignAttentionSettings,
  updateAdministrativeCampaignAttentionSettings
} from "../services/adminCampaignAttention.js";
import {
  createAdministrativeCampaignAudience,
  duplicateAdministrativeCampaignAudience,
  getAdministrativeCampaignAudience,
  listAdministrativeCampaignAudiences,
  archiveAdministrativeCampaignAudience,
  updateAdministrativeCampaignAudience
} from "../services/adminCampaignAudiences.js";
import { getAdministrativeCampaignCalendar } from "../services/adminCampaignCalendar.js";
import {
  validateAdministrativeCampaignFrequency
} from "../utils/adminCampaignFrequency.js";
import { validateAdministrativeCampaignSchedule } from "../utils/adminCampaignSchedule.js";
import { validateAdministrativeCampaignRules } from "../utils/adminCampaignTargeting.js";
import {
  resolveAdministrativeCampaignAnalyticsRange,
  getAdministrativeCampaignAnalyticsSummary,
  getAdministrativeCampaignAnalyticsTimeseries,
  getAdministrativeCampaignAnalyticsCampaigns,
  getAdministrativeCampaignAnalyticsDetail,
  getAdministrativeCampaignAnalyticsBreakdown
} from "../services/adminCampaignAnalytics.js";
import {
  activateAdministrativeCampaignExperiment,
  archiveAdministrativeCampaignExperiment,
  completeAdministrativeCampaignExperiment,
  createAdministrativeCampaignExperimentDraft,
  createAdministrativeCampaignExperimentRevision,
  decideAdministrativeCampaignExperiment,
  getAdministrativeCampaignExperimentReport,
  listAdministrativeCampaignExperiments,
  listAdministrativeCampaignExperimentRevisions,
  pauseAdministrativeCampaignExperiment
} from "../services/adminCampaignExperiments.js";
import {
  activateAdministrativeCampaignSequence,
  archiveAdministrativeCampaignSequence,
  createAdministrativeCampaignSequence,
  createAdministrativeCampaignSequenceRevision,
  getAdministrativeCampaignSequenceCampaignOptions,
  getAdministrativeCampaignSequenceStats,
  listAdministrativeCampaignSequences,
  listAdministrativeCampaignSequenceRevisions,
  pauseAdministrativeCampaignSequence
} from "../services/adminCampaignSequences.js";

const router = Router();
const objectId = Joi.string().hex().length(24);
const safeText = Joi.string().trim().max(5_000).pattern(/^[^<>{}\u0000-\u001f]*$/u);
const campaignKey = Joi.string().trim().lowercase().max(120).pattern(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/);
const safeUrl = Joi.string().max(2_048).pattern(/^(?:\/(?!\/)[^\\\u0000-\u001f]*|https?:\/\/[^\\\u0000-\u001f]+)$/u);
const placementKey = Joi.string().trim().lowercase().max(120).pattern(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/);
const campaignRules = Joi.any().allow(null).default(null).custom((value, helpers) => {
  const error = validateAdministrativeCampaignRules(value);
  return error ? helpers.error("any.invalid") : value;
});
const campaignFrequency = Joi.object({
  mode: Joi.string().valid("always", "once", "once_per_revision", "once_per_app_version", "per_session", "daily", "weekly", "custom_window", "cooldown").default("always"),
  maxCount: Joi.number().integer().min(1).max(50).default(1),
  windowMinutes: Joi.number().integer().min(5).max(525600).default(60),
  cooldownMinutes: Joi.number().integer().min(5).max(525600).default(60),
  hideAfterDismissal: Joi.boolean().default(false)
}).default({});
const campaignSchedule = Joi.object({
  mode: Joi.string().valid("campaign_window", "weekly").default("campaign_window"),
  timezone: Joi.string().max(64).allow(null).default(null),
  daysOfWeek: Joi.array().max(7).items(Joi.number().integer().min(0).max(6)).unique().default([]),
  timeWindows: Joi.array().max(8).items(Joi.object({
    start: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).required(),
    end: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).required()
  })).default([])
}).default({}).custom((value, helpers) => (
  validateAdministrativeCampaignSchedule(value) ? helpers.error("any.invalid") : value
));
const savedAudience = Joi.alternatives().try(
  Joi.object({
    audienceId: objectId.required(),
    version: Joi.number().integer().min(1).required()
  }),
  Joi.object({
    audienceId: Joi.valid(null).required(),
    version: Joi.valid(null).required()
  })
).allow(null).default(null);

const revisionSchema = Joi.object({
  content: Joi.object({
    title: safeText.required().max(160),
    description: safeText.allow("").max(1_000),
    icon: Joi.string().allow(null).max(128),
    eyebrow: safeText.allow("").max(100),
    detailHeading: safeText.allow("").max(160),
    detailPoints: Joi.array().max(3).items(safeText.max(1_000)),
    illustration: Joi.string().valid(...ADMIN_CAMPAIGN_ILLUSTRATIONS).allow(null),
    imageMediaId: objectId.allow(null)
  }).required(),
  design: Joi.object({
    theme: Joi.string().valid("light", "dark", "adaptive"),
    backgroundColor: Joi.string().allow(null).max(24),
    textColor: Joi.string().allow(null).max(24),
    accentColor: Joi.string().allow(null).max(24),
    gradient: Joi.object({
      start: Joi.string().pattern(/^#[0-9a-fA-F]{6}$/),
      middle: Joi.string().pattern(/^#[0-9a-fA-F]{6}$/),
      end: Joi.string().pattern(/^#[0-9a-fA-F]{6}$/)
    }),
    layout: Joi.string().valid("standard", "compact", "hero", "modal", "notice", "service_promo", "partner"),
    textAlign: Joi.string().valid("right", "center", "left"),
    imageFit: Joi.string().valid("cover", "contain"),
    imagePosition: Joi.string().valid("right", "center", "left", "top", "bottom")
  }).default({}),
  cta: Joi.object({
    label: safeText.allow("").max(100),
    url: safeUrl.allow(null, "").default(null),
    kind: Joi.string().valid("internal", "external").default("internal")
  }).default({}),
  links: Joi.array().max(20).items(Joi.object({
    label: safeText.required().max(100),
    url: safeUrl.required(),
    kind: Joi.string().valid("internal", "external").required()
  }).custom((value, helpers) => {
    const internal = value.kind === "internal" && value.url.startsWith("/");
    const external = value.kind === "external" && /^https?:\/\//i.test(value.url);
    return internal || external ? value : helpers.error("any.invalid");
  })).default([]),
  mediaIds: Joi.array().max(20).items(objectId).default([]),
  placements: Joi.array().min(1).max(20).unique().items(placementKey).required(),
  targeting: Joi.object({
    audience: Joi.string().valid("all", "guest", "authenticated").default("all"),
    categoryIds: Joi.array().max(100).items(objectId).unique().default([]),
    platforms: Joi.array().min(1).max(2).unique().items(Joi.string().valid("web", "native")).default(["web", "native"]),
    rules: campaignRules,
    savedAudience
  }).default({}),
  frequency: campaignFrequency,
  schedule: campaignSchedule,
  campaignType: Joi.string().valid(...ADMIN_CAMPAIGN_TYPES),
  experimentId: objectId.allow(null),
  sequenceId: objectId.allow(null),
  changeSummary: safeText.allow("").max(1_000)
});

const idParams = Joi.object({ id: objectId.required() });
const revisionParams = Joi.object({
  id: objectId.required(),
  revisionId: objectId.required()
});
const revisionUpdateSchema = revisionSchema.fork(
  [
    "content",
    "design",
    "cta",
    "links",
    "mediaIds",
    "placements",
    "targeting",
    "frequency",
    "schedule",
    "campaignType",
    "experimentId",
    "sequenceId",
    "changeSummary"
  ],
  (schema) => schema.optional()
).min(1);

function redact(value) {
  const clone = JSON.parse(JSON.stringify(value || {}));
  const keys = new Set(["password", "token", "secret", "authorization", "eligibilityToken"]);
  const walk = (item) => {
    if (!item || typeof item !== "object") return;
    for (const [key, child] of Object.entries(item)) {
      if (keys.has(key.toLowerCase())) item[key] = "***";
      else walk(child);
    }
  };
  walk(clone);
  return clone;
}

async function audit(req, action, {
  campaignId,
  revisionId,
  result = "success",
  changes = {}
} = {}) {
  await AdminAuditLog.create({
    adminId: req.user.id,
    action,
    method: req.method,
    route: `${req.baseUrl}${req.path}`,
    params: redact(req.params),
    query: redact(req.query),
    body: redact(req.body),
    ip: req.ip,
    resourceType: "admin_campaign",
    resourceId: campaignId ? String(campaignId) : null,
    revisionId: revisionId ? String(revisionId) : null,
    result,
    changes
  });
}

async function errorResponse(res, error, fallback = "Administrative campaign operation failed") {
  const req = res.locals?.campaignRequest || res.req;
  if (req?.user) {
    try {
      await audit(req, "campaign.operation_failure", {
        campaignId: req.params?.id,
        revisionId: req.params?.revisionId,
        result: "failure",
        changes: { errorCode: error?.code || "CAMPAIGN_OPERATION_FAILED" }
      });
    } catch (auditError) {
      console.error("Administrative campaign failure audit could not be recorded:", auditError);
      return res.status(500).json({ error: "Audit logging failed", code: "AUDIT_LOG_FAILED" });
    }
  }
  if (error?.code === 11000) {
    return res.status(409).json({ error: "A campaign or revision with the same key already exists", code: "DUPLICATE" });
  }
  const message = error?.message || fallback;
  const known = [
    "not editable",
    "cannot",
    "requires",
    "cannot be",
    "does not",
    "invalid",
    "only ",
    "no editable",
    "references",
    "must",
    "immutable",
    "changed concurrently",
    "unpublished",
    "not an"
  ];
  const normalized = message.toLowerCase();
  if (error?.code === "AUDIENCE_IN_USE") {
    return res.status(409).json({
      error: message,
      code: error.code,
      linkedCampaigns: error.links || []
    });
  }
  const status = normalized.includes("not found")
    ? 404
    : normalized.includes("changed concurrently") || normalized.includes("in use")
      ? 409
      : known.some((fragment) => normalized.includes(fragment))
        ? 400
        : 500;
  if (status === 500) console.error("Administrative campaign operation failed:", error);
  return res.status(status).json({
    error: status === 500 ? fallback : message,
    code: status === 500 ? "INTERNAL_ERROR" : "CAMPAIGN_VALIDATION_FAILED"
  });
}

router.use(auth, requireRole(["admin", "supervisor"]));
router.use((req, res, next) => {
  res.locals.campaignRequest = req;
  next();
});
router.use(rateLimit({
  windowMs: 60_000,
  max: 120,
  message: "لقد تجاوزت الحد المسموح به لطلبات إدارة الحملات."
}));

router.get(
  "/",
  requireAdminCampaignPermission("campaigns_read"),
  validateQuery(Joi.object({
    page: Joi.number().integer().min(1).max(10_000).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
    q: Joi.string().trim().max(120).allow("").default(""),
    status: Joi.string().valid(...ADMIN_CAMPAIGN_STATUSES),
    type: Joi.string().valid(...ADMIN_CAMPAIGN_TYPES),
    sort: Joi.string().valid("updatedAt", "createdAt", "priority", "startAt").default("updatedAt")
  })),
  async (req, res) => {
    try {
      res.json(await listAdministrativeCampaigns(req.query));
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

router.get(
  "/summary",
  requireAdminCampaignPermission("campaigns_read"),
  async (_req, res) => {
    try {
      res.json(await getAdministrativeCampaignSummary());
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

const experimentVariantSchema = Joi.object({
  key: Joi.string().trim().lowercase().max(32).pattern(/^[a-z0-9_-]+$/).required(),
  label: safeText.required().max(80),
  revisionId: objectId.required(),
  allocation: Joi.number().integer().min(1).max(99).required()
}).required();
const experimentRevisionInputSchema = Joi.object({
  variants: Joi.array().length(2).items(experimentVariantSchema).required(),
  primaryMetric: Joi.string().valid("unique_ctr", "unique_conversion_rate").required(),
  minimumUniqueViewers: Joi.number().integer().min(20).max(10_000).required(),
  durationDays: Joi.number().integer().min(7).max(90).required(),
  changeSummary: safeText.allow("").max(1_000).default("")
}).custom((value, helpers) => (
  value.variants[0].allocation + value.variants[1].allocation === 100
    ? value
    : helpers.error("any.invalid")
));
const sequenceStepSchema = Joi.object({
  key: Joi.string().trim().lowercase().max(64).pattern(/^[a-z0-9_-]+$/).required(),
  title: safeText.required().max(120),
  campaignId: objectId.required(),
  campaignRevisionId: objectId.required(),
  placementKey: placementKey.required(),
  waitMs: Joi.number().integer().min(0).max(90 * 24 * 60 * 60_000).default(0),
  condition: Joi.string().valid("always", "account_unverified", "no_active_store").default("always"),
  onConditionFalse: Joi.string().valid("wait", "skip", "exit").default("skip")
}).required();
const sequenceRevisionInputSchema = Joi.object({
  entryEvent: Joi.string().valid("user_registered").default("user_registered"),
  exitGoal: Joi.string().valid("none", "verified_account", "active_store").default("none"),
  expiresAfterDays: Joi.number().integer().min(1).max(365).required(),
  steps: Joi.array().min(1).max(20).items(sequenceStepSchema).required(),
  changeSummary: safeText.allow("").max(1_000).default("")
});

router.get(
  "/experiments",
  requireAdminCampaignPermission("campaigns_read"),
  validateQuery(Joi.object({
    page: Joi.number().integer().min(1).max(10_000).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
    status: Joi.string().valid("draft", "active", "paused", "completed", "archived")
  })),
  async (req, res) => {
    try {
      res.json(await listAdministrativeCampaignExperiments(req.query));
    } catch (error) {
      errorResponse(res, error, "Campaign experiments could not be loaded");
    }
  }
);

router.post(
  "/experiments",
  requireAdminCampaignPermission("campaigns_write"),
  validateBody(Joi.object({
    campaignId: objectId.required(),
    name: safeText.required().max(160)
  })),
  async (req, res) => {
    try {
      const experiment = await createAdministrativeCampaignExperimentDraft({
        ...req.body,
        actorId: req.user.id
      });
      await audit(req, "campaign.experiment.create", { campaignId: req.body.campaignId, changes: { experimentId: experiment._id } });
      res.status(201).json(experiment);
    } catch (error) {
      errorResponse(res, error, "Campaign experiment could not be created");
    }
  }
);

router.post(
  "/experiments/:id/revisions",
  requireAdminCampaignPermission("campaigns_write"),
  validateParams(idParams),
  validateBody(experimentRevisionInputSchema),
  async (req, res) => {
    try {
      const revision = await createAdministrativeCampaignExperimentRevision({
        experimentId: req.params.id,
        actorId: req.user.id,
        ...req.body
      });
      await audit(req, "campaign.experiment.revision.create", {
        campaignId: req.params.id,
        revisionId: revision._id,
        changes: { version: revision.version, primaryMetric: revision.primaryMetric }
      });
      res.status(201).json(revision);
    } catch (error) {
      errorResponse(res, error, "Campaign experiment revision could not be created");
    }
  }
);

router.get(
  "/experiments/:id/report",
  requireAdminCampaignPermission("campaigns_read"),
  validateParams(idParams),
  validateQuery(Joi.object({ revisionId: objectId })),
  async (req, res) => {
    try {
      res.json(await getAdministrativeCampaignExperimentReport({
        experimentId: req.params.id,
        revisionId: req.query.revisionId
      }));
    } catch (error) {
      errorResponse(res, error, "Campaign experiment report could not be loaded");
    }
  }
);

router.get(
  "/experiments/:id/revisions",
  requireAdminCampaignPermission("campaigns_read"),
  validateParams(idParams),
  async (req, res) => {
    try {
      res.json(await listAdministrativeCampaignExperimentRevisions(req.params.id));
    } catch (error) {
      errorResponse(res, error, "Campaign experiment revisions could not be loaded");
    }
  }
);

router.post(
  "/experiments/:id/activate",
  requireAdminCampaignPermission("campaigns_publish"),
  validateParams(idParams),
  async (req, res) => {
    try {
      const experiment = await activateAdministrativeCampaignExperiment({
        experimentId: req.params.id,
        actorId: req.user.id
      });
      await audit(req, "campaign.experiment.activate", { campaignId: experiment.campaignId, changes: { experimentId: experiment._id } });
      res.json(experiment);
    } catch (error) {
      errorResponse(res, error, "Campaign experiment could not be activated");
    }
  }
);

router.post(
  "/experiments/:id/pause",
  requireAdminCampaignPermission("campaigns_publish"),
  validateParams(idParams),
  async (req, res) => {
    try {
      const experiment = await pauseAdministrativeCampaignExperiment({
        experimentId: req.params.id,
        actorId: req.user.id
      });
      await audit(req, "campaign.experiment.pause", { campaignId: experiment.campaignId, changes: { experimentId: experiment._id } });
      res.json(experiment);
    } catch (error) {
      errorResponse(res, error, "Campaign experiment could not be paused");
    }
  }
);

router.post(
  "/experiments/:id/complete",
  requireAdminCampaignPermission("campaigns_publish"),
  validateParams(idParams),
  async (req, res) => {
    try {
      const experiment = await completeAdministrativeCampaignExperiment({
        experimentId: req.params.id,
        actorId: req.user.id
      });
      await audit(req, "campaign.experiment.complete", { campaignId: experiment.campaignId, changes: { experimentId: experiment._id } });
      res.json(experiment);
    } catch (error) {
      errorResponse(res, error, "Campaign experiment could not be completed");
    }
  }
);

router.post(
  "/experiments/:id/decision",
  requireAdminCampaignPermission("campaigns_publish"),
  validateParams(idParams),
  validateBody(Joi.object({
    winnerVariantKey: Joi.string().trim().lowercase().max(32).pattern(/^[a-z0-9_-]+$/).allow(null).default(null),
    reason: safeText.required().min(10).max(1_000)
  })),
  async (req, res) => {
    try {
      const experiment = await decideAdministrativeCampaignExperiment({
        experimentId: req.params.id,
        actorId: req.user.id,
        ...req.body
      });
      await audit(req, "campaign.experiment.decision", {
        campaignId: experiment.campaignId,
        changes: { winnerVariantKey: experiment.winnerVariantKey, reason: experiment.decisionReason }
      });
      res.json(experiment);
    } catch (error) {
      errorResponse(res, error, "Campaign experiment decision could not be saved");
    }
  }
);

router.post(
  "/experiments/:id/archive",
  requireAdminCampaignPermission("campaigns_publish"),
  validateParams(idParams),
  async (req, res) => {
    try {
      const experiment = await archiveAdministrativeCampaignExperiment({
        experimentId: req.params.id,
        actorId: req.user.id
      });
      await audit(req, "campaign.experiment.archive", { campaignId: experiment.campaignId, changes: { experimentId: experiment._id } });
      res.json(experiment);
    } catch (error) {
      errorResponse(res, error, "Campaign experiment could not be archived");
    }
  }
);

router.get(
  "/sequences",
  requireAdminCampaignPermission("campaigns_read"),
  validateQuery(Joi.object({
    page: Joi.number().integer().min(1).max(10_000).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
    status: Joi.string().valid("draft", "active", "paused", "archived")
  })),
  async (req, res) => {
    try {
      res.json(await listAdministrativeCampaignSequences(req.query));
    } catch (error) {
      errorResponse(res, error, "Campaign sequences could not be loaded");
    }
  }
);

router.post(
  "/sequences",
  requireAdminCampaignPermission("campaigns_write"),
  validateBody(Joi.object({
    key: campaignKey.required(),
    name: safeText.required().max(160),
    priority: Joi.number().integer().min(0).max(1_000).default(100)
  })),
  async (req, res) => {
    try {
      const sequence = await createAdministrativeCampaignSequence({
        ...req.body,
        actorId: req.user.id
      });
      await audit(req, "campaign.sequence.create", { campaignId: sequence._id, changes: { sequenceId: sequence._id, key: sequence.key } });
      res.status(201).json(sequence);
    } catch (error) {
      errorResponse(res, error, "Campaign sequence could not be created");
    }
  }
);

router.post(
  "/sequences/:id/revisions",
  requireAdminCampaignPermission("campaigns_write"),
  validateParams(idParams),
  validateBody(sequenceRevisionInputSchema),
  async (req, res) => {
    try {
      const revision = await createAdministrativeCampaignSequenceRevision({
        sequenceId: req.params.id,
        actorId: req.user.id,
        ...req.body
      });
      await audit(req, "campaign.sequence.revision.create", {
        campaignId: req.params.id,
        revisionId: revision._id,
        changes: { version: revision.version, stepCount: revision.steps.length }
      });
      res.status(201).json(revision);
    } catch (error) {
      errorResponse(res, error, "Campaign sequence revision could not be created");
    }
  }
);

router.get(
  "/sequences/:id/stats",
  requireAdminCampaignPermission("campaigns_read"),
  validateParams(idParams),
  async (req, res) => {
    try {
      res.json(await getAdministrativeCampaignSequenceStats(req.params.id));
    } catch (error) {
      errorResponse(res, error, "Campaign sequence statistics could not be loaded");
    }
  }
);

router.get(
  "/sequences/:id/revisions",
  requireAdminCampaignPermission("campaigns_read"),
  validateParams(idParams),
  async (req, res) => {
    try {
      res.json(await listAdministrativeCampaignSequenceRevisions(req.params.id));
    } catch (error) {
      errorResponse(res, error, "Campaign sequence revisions could not be loaded");
    }
  }
);

router.get(
  "/sequences/:id/campaign-options",
  requireAdminCampaignPermission("campaigns_read"),
  validateParams(idParams),
  async (req, res) => {
    try {
      res.json(await getAdministrativeCampaignSequenceCampaignOptions(req.params.id));
    } catch (error) {
      errorResponse(res, error, "Linked campaign options could not be loaded");
    }
  }
);

router.post(
  "/sequences/:id/activate",
  requireAdminCampaignPermission("campaigns_publish"),
  validateParams(idParams),
  async (req, res) => {
    try {
      const sequence = await activateAdministrativeCampaignSequence({
        sequenceId: req.params.id,
        actorId: req.user.id
      });
      await audit(req, "campaign.sequence.activate", { campaignId: sequence._id, changes: { sequenceId: sequence._id } });
      res.json(sequence);
    } catch (error) {
      errorResponse(res, error, "Campaign sequence could not be activated");
    }
  }
);

router.post(
  "/sequences/:id/pause",
  requireAdminCampaignPermission("campaigns_publish"),
  validateParams(idParams),
  async (req, res) => {
    try {
      const sequence = await pauseAdministrativeCampaignSequence({
        sequenceId: req.params.id,
        actorId: req.user.id
      });
      await audit(req, "campaign.sequence.pause", { campaignId: sequence._id, changes: { sequenceId: sequence._id } });
      res.json(sequence);
    } catch (error) {
      errorResponse(res, error, "Campaign sequence could not be paused");
    }
  }
);

router.post(
  "/sequences/:id/archive",
  requireAdminCampaignPermission("campaigns_publish"),
  validateParams(idParams),
  async (req, res) => {
    try {
      const sequence = await archiveAdministrativeCampaignSequence({
        sequenceId: req.params.id,
        actorId: req.user.id
      });
      await audit(req, "campaign.sequence.archive", { campaignId: sequence._id, changes: { sequenceId: sequence._id } });
      res.json(sequence);
    } catch (error) {
      errorResponse(res, error, "Campaign sequence could not be archived");
    }
  }
);

const analyticsQuerySchema = Joi.object({
  preset: Joi.string().valid("today", "day", "7", "30", "90"),
  from: Joi.date().iso(),
  to: Joi.date().iso(),
  status: Joi.string().valid(...ADMIN_CAMPAIGN_STATUSES),
  type: Joi.string().valid(...ADMIN_CAMPAIGN_TYPES),
  platform: Joi.string().valid("web", "native"),
  placementKey,
  categoryId: objectId,
  governorateId: objectId,
  cityId: objectId,
  campaignId: objectId,
  interval: Joi.string().valid("day", "week").default("day"),
  dimension: Joi.string().valid("placementKey", "platform", "categoryId", "governorateId", "cityId").default("placementKey"),
  page: Joi.number().integer().min(1).max(10_000).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
  sort: Joi.string().valid("impressions", "uniqueViewers", "clicks", "uniqueClickers", "ctr", "closes", "closeRate", "conversions", "conversionRate", "name", "priority").default("impressions"),
  order: Joi.string().valid("asc", "desc").default("desc"),
  kind: Joi.string().valid("summary", "campaigns").default("campaigns")
});

function analyticsFilters(query) {
  return {
    status: query.status,
    type: query.type,
    platform: query.platform,
    placementKey: query.placementKey,
    categoryId: query.categoryId,
    governorateId: query.governorateId,
    cityId: query.cityId,
    campaignId: query.campaignId
  };
}

function csvSafe(value) {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

router.get(
  "/analytics/summary",
  requireAdminCampaignPermission("campaigns_read"),
  validateQuery(analyticsQuerySchema),
  async (req, res) => {
    try {
      const range = resolveAdministrativeCampaignAnalyticsRange(req.query);
      res.json(await getAdministrativeCampaignAnalyticsSummary({ range, filters: analyticsFilters(req.query) }));
    } catch (error) {
      errorResponse(res, error, "Campaign analytics summary could not be loaded");
    }
  }
);

router.get(
  "/analytics/timeseries",
  requireAdminCampaignPermission("campaigns_read"),
  validateQuery(analyticsQuerySchema),
  async (req, res) => {
    try {
      const range = resolveAdministrativeCampaignAnalyticsRange(req.query);
      res.json({ items: await getAdministrativeCampaignAnalyticsTimeseries({ range, filters: analyticsFilters(req.query), interval: req.query.interval }) });
    } catch (error) {
      errorResponse(res, error, "Campaign analytics timeline could not be loaded");
    }
  }
);

router.get(
  "/analytics/campaigns",
  requireAdminCampaignPermission("campaigns_read"),
  validateQuery(analyticsQuerySchema),
  async (req, res) => {
    try {
      const range = resolveAdministrativeCampaignAnalyticsRange(req.query);
      res.json(await getAdministrativeCampaignAnalyticsCampaigns({
        range,
        filters: analyticsFilters(req.query),
        page: req.query.page,
        limit: req.query.limit,
        sort: req.query.sort,
        order: req.query.order
      }));
    } catch (error) {
      errorResponse(res, error, "Campaign analytics performance could not be loaded");
    }
  }
);

router.get(
  "/analytics/breakdown",
  requireAdminCampaignPermission("campaigns_read"),
  validateQuery(analyticsQuerySchema),
  async (req, res) => {
    try {
      const range = resolveAdministrativeCampaignAnalyticsRange(req.query);
      res.json({ items: await getAdministrativeCampaignAnalyticsBreakdown({ range, filters: analyticsFilters(req.query), dimension: req.query.dimension }) });
    } catch (error) {
      errorResponse(res, error, "Campaign analytics breakdown could not be loaded");
    }
  }
);

router.get(
  "/analytics/campaigns/:id",
  requireAdminCampaignPermission("campaigns_read"),
  validateParams(Joi.object({ id: objectId.required() })),
  validateQuery(analyticsQuerySchema),
  async (req, res) => {
    try {
      const range = resolveAdministrativeCampaignAnalyticsRange(req.query);
      res.json(await getAdministrativeCampaignAnalyticsDetail({ campaignId: req.params.id, range, filters: analyticsFilters(req.query) }));
    } catch (error) {
      errorResponse(res, error, "Campaign analytics details could not be loaded");
    }
  }
);

router.get(
  "/analytics/export",
  requireAdminCampaignPermission("campaigns_read"),
  validateQuery(analyticsQuerySchema),
  async (req, res) => {
    try {
      const range = resolveAdministrativeCampaignAnalyticsRange(req.query);
      const filters = analyticsFilters(req.query);
      const result = req.query.kind === "summary"
        ? { summary: await getAdministrativeCampaignAnalyticsSummary({ range, filters }) }
        : { campaigns: await getAdministrativeCampaignAnalyticsCampaigns({ range, filters, page: 1, limit: 5000, sort: req.query.sort, order: req.query.order }) };
      const rows = [];
      if (req.query.kind === "summary") {
        const metrics = result.summary.metrics;
        rows.push(["المؤشر", "القيمة"]);
        rows.push(["المنطقة الزمنية", "Asia/Aden"]);
        rows.push(["بداية النطاق", range.from.toISOString()]);
        rows.push(["نهاية النطاق", range.to.toISOString()]);
        for (const [key, value] of Object.entries(metrics)) rows.push([key, typeof value === "number" ? value : String(value)]);
      } else {
        rows.push(["المنطقة الزمنية", "Asia/Aden"]);
        rows.push(["بداية النطاق", range.from.toISOString()]);
        rows.push(["نهاية النطاق", range.to.toISOString()]);
        rows.push([]);
        rows.push(["الحملة", "مفتاح الحملة", "النوع", "الحالة", "الأولوية", "المشاهدات", "المشاهدون الفريدون", "النقرات", "الناقرون الفريدون", "نسبة النقر CTR", "الإغلاقات", "معدل الإغلاق", "التحويلات", "معدل التحويل"]);
        for (const item of result.campaigns.items.slice(0, 5000)) {
          rows.push([item.name, item.key, item.type, item.status, item.priority, item.impressions, item.uniqueViewers, item.clicks, item.uniqueClickers, item.ctr, item.closes, item.closeRate, item.conversions, item.conversionRate]);
        }
        if (result.campaigns.pagination.total > result.campaigns.items.length) {
          rows.push([]);
          rows.push(["ملاحظة", `تم تضمين أول ${result.campaigns.items.length} حملة من أصل ${result.campaigns.pagination.total}.`]);
        }
      }
      await audit(req, "campaign.analytics.export", {
        result: "success",
        changes: { kind: req.query.kind, from: range.from.toISOString(), to: range.to.toISOString(), timezone: "Asia/Aden" }
      });
      const csv = `\ufeff${rows.map((row) => row.map(csvSafe).join(",")).join("\r\n")}`;
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="souqak-campaign-analytics-${range.from.toISOString().slice(0, 10)}.csv"`);
      res.send(csv);
    } catch (error) {
      errorResponse(res, error, "Campaign analytics export could not be created");
    }
  }
);

router.post(
  "/",
  requireAdminCampaignPermission("campaigns_write"),
  validateBody(Joi.object({
    key: campaignKey.required(),
    name: safeText.required().max(160),
    type: Joi.string().valid(...ADMIN_CAMPAIGN_TYPES).required(),
    priority: Joi.number().integer().min(0).max(1_000).default(100),
    startAt: Joi.date().iso().required(),
    endAt: Joi.date().iso().greater(Joi.ref("startAt")).required(),
    timezone: Joi.string().trim().max(64).pattern(/^[A-Za-z_+-]+(?:\/[A-Za-z0-9_+-]+)*$/).required(),
    ownerId: objectId
  })),
  async (req, res) => {
    try {
      const campaign = await createAdministrativeCampaignDraft({
        actorId: req.user.id,
        input: req.body
      });
      await audit(req, "campaign.create", { campaignId: campaign._id, changes: { key: campaign.key, status: campaign.status } });
      res.status(201).json(campaign);
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

router.get(
  "/editor/:id?",
  requireAdminCampaignPermission("campaigns_write"),
  validateParams(Joi.object({ id: objectId })),
  async (req, res) => {
    try {
      const { id } = req.params;
      const campaign = id ? await getAdministrativeCampaign(id) : null;
      const revision = campaign
        ? await AdminCampaignRevision.findOne({ campaignId: campaign._id, publishedAt: null })
          .sort({ version: -1 }).lean()
          || (campaign.currentRevisionId
            ? await AdminCampaignRevision.findOne({ _id: campaign.currentRevisionId, campaignId: campaign._id }).lean()
            : null)
        : null;
      await ensureDefaultAdministrativeCampaignPlacements();
      const placements = await AdminCampaignPlacement.find()
        .select("key client enabled allowedTypes maxPerPage -_id").sort({ key: 1 }).lean();
      res.json({ campaign, revision, placements });
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

router.get(
  "/placements",
  requireAdminCampaignPermission("campaigns_placements"),
  async (_req, res) => {
    try {
      await ensureDefaultAdministrativeCampaignPlacements();
      const placements = await AdminCampaignPlacement.find().sort({ key: 1 }).lean();
      res.json(placements);
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

router.put(
  "/placements/:key",
  requireAdminCampaignPermission("campaigns_placements"),
  validateParams(Joi.object({ key: placementKey.required() })),
  validateBody(Joi.object({
    channel: Joi.string().valid("web", "native", "both"),
    surface: Joi.string().valid("home", "category", "search", "service", "global", "app", "web", "push"),
    client: Joi.string().valid("web", "native", "both"),
    layout: Joi.string().valid("hero", "carousel", "card", "feed", "top", "notice", "modal", "fullscreen"),
    allowedTypes: Joi.array().min(1).max(8).unique().items(Joi.string().valid(...ADMIN_CAMPAIGN_TYPES)),
    maxPerPage: Joi.number().integer().min(1).max(10),
    popupPolicy: Joi.string().valid("allow", "single", "blocked"),
    priorityRule: Joi.string().valid("priority_then_created", "priority_then_revision"),
    enabled: Joi.boolean(),
    version: Joi.number().integer().min(1)
  }).min(1)),
  async (req, res) => {
    try {
      if (!ADMIN_CAMPAIGN_PLACEMENTS.some(({ key }) => key === req.params.key)) {
        return res.status(404).json({ error: "Administrative campaign placement not found", code: "PLACEMENT_NOT_FOUND" });
      }
      const placement = await updateAdministrativeCampaignPlacement(req.params.key, req.body);
      await audit(req, "campaign.placement.update", { changes: req.body });
      res.json(placement);
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

router.put(
  "/emergency-stop",
  requireAdminCampaignPermission("campaigns_publish"),
  validateBody(Joi.object({
    enabled: Joi.boolean().required(),
    reason: Joi.when("enabled", { is: true, then: Joi.string().trim().min(3).max(1_000).required(), otherwise: Joi.forbidden() })
  })),
  async (req, res) => {
    try {
      const state = await setAdministrativeCampaignEmergency({
        enabled: req.body.enabled,
        actorId: req.user.id,
        reason: req.body.reason
      });
      await audit(req, "campaign.emergency_stop", { changes: { enabled: state.enabled } });
      res.json(state);
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

router.get(
  "/emergency-stop",
  requireAdminCampaignPermission("campaigns_read"),
  async (_req, res) => {
    try {
      res.json((await getAdministrativeCampaignEmergencyState()) || { key: "global", enabled: false });
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

router.get(
  "/calendar",
  requireAdminCampaignPermission("campaigns_read"),
  validateQuery(Joi.object({
    from: Joi.date().iso().required(),
    to: Joi.date().iso().greater(Joi.ref("from")).required(),
    status: Joi.string().valid(...ADMIN_CAMPAIGN_STATUSES),
    type: Joi.string().valid(...ADMIN_CAMPAIGN_TYPES),
    platform: Joi.string().valid("web", "native"),
    placementKey
  })),
  async (req, res) => {
    try {
      res.json(await getAdministrativeCampaignCalendar(req.query));
    } catch (error) {
      errorResponse(res, error, "Campaign calendar could not be loaded");
    }
  }
);

router.get(
  "/attention-settings",
  requireAdminCampaignPermission("campaigns_read"),
  async (_req, res) => {
    try {
      res.json(await getAdministrativeCampaignAttentionSettings());
    } catch (error) {
      errorResponse(res, error, "Campaign attention settings could not be loaded");
    }
  }
);

router.put(
  "/attention-settings",
  requireAdminCampaignPermission("campaigns_write"),
  validateBody(Joi.object({
    maxPopupsPerDay: Joi.number().integer().min(0).max(20),
    maxPopupsPerSession: Joi.number().integer().min(0).max(10),
    minPopupIntervalMinutes: Joi.number().integer().min(0).max(1440),
    maxCampaignsPerPage: Joi.number().integer().min(1).max(50)
  }).min(1)),
  async (req, res) => {
    try {
      const settings = await updateAdministrativeCampaignAttentionSettings({
        actorId: req.user.id,
        updates: req.body
      });
      await audit(req, "campaign.attention_settings.update", { changes: req.body });
      res.json(settings);
    } catch (error) {
      errorResponse(res, error, "Campaign attention settings could not be updated");
    }
  }
);

router.get(
  "/audiences",
  requireAdminCampaignPermission("campaigns_read"),
  async (_req, res) => {
    try {
      res.json(await listAdministrativeCampaignAudiences());
    } catch (error) {
      errorResponse(res, error, "Saved audiences could not be loaded");
    }
  }
);

router.post(
  "/audiences",
  requireAdminCampaignPermission("campaigns_write"),
  validateBody(Joi.object({
    name: safeText.required().max(100),
    description: safeText.allow("").max(500).default(""),
    rules: campaignRules.required()
  })),
  async (req, res) => {
    try {
      const audience = await createAdministrativeCampaignAudience({
        actorId: req.user.id,
        ...req.body
      });
      await audit(req, "campaign.audience.create", { changes: { audienceId: audience.audienceId, version: audience.version } });
      res.status(201).json(audience);
    } catch (error) {
      errorResponse(res, error, "Saved audience could not be created");
    }
  }
);

router.get(
  "/audiences/:audienceId",
  requireAdminCampaignPermission("campaigns_read"),
  validateParams(Joi.object({ audienceId: objectId.required() })),
  async (req, res) => {
    try {
      res.json(await getAdministrativeCampaignAudience(req.params.audienceId));
    } catch (error) {
      errorResponse(res, error, "Saved audience could not be loaded");
    }
  }
);

router.patch(
  "/audiences/:audienceId",
  requireAdminCampaignPermission("campaigns_write"),
  validateParams(Joi.object({ audienceId: objectId.required() })),
  validateBody(Joi.object({
    name: safeText.required().max(100),
    description: safeText.allow("").max(500).default(""),
    rules: campaignRules.required()
  })),
  async (req, res) => {
    try {
      const audience = await updateAdministrativeCampaignAudience({
        actorId: req.user.id,
        audienceId: req.params.audienceId,
        ...req.body
      });
      await audit(req, "campaign.audience.version.create", {
        changes: { audienceId: audience.audienceId, version: audience.version }
      });
      res.status(201).json(audience);
    } catch (error) {
      errorResponse(res, error, "Saved audience version could not be created");
    }
  }
);

router.post(
  "/audiences/:audienceId/duplicate",
  requireAdminCampaignPermission("campaigns_write"),
  validateParams(Joi.object({ audienceId: objectId.required() })),
  validateBody(Joi.object({ name: safeText.required().max(100) })),
  async (req, res) => {
    try {
      const audience = await duplicateAdministrativeCampaignAudience({
        actorId: req.user.id,
        audienceId: req.params.audienceId,
        name: req.body.name
      });
      await audit(req, "campaign.audience.duplicate", {
        changes: { sourceAudienceId: req.params.audienceId, audienceId: audience.audienceId }
      });
      res.status(201).json(audience);
    } catch (error) {
      errorResponse(res, error, "Saved audience could not be duplicated");
    }
  }
);

router.post(
  "/audiences/:audienceId/archive",
  requireAdminCampaignPermission("campaigns_write"),
  validateParams(Joi.object({ audienceId: objectId.required() })),
  async (req, res) => {
    try {
      const audience = await archiveAdministrativeCampaignAudience({
        actorId: req.user.id,
        audienceId: req.params.audienceId
      });
      await audit(req, "campaign.audience.archive", {
        changes: { audienceId: audience.audienceId, version: audience.version }
      });
      res.json(audience);
    } catch (error) {
      errorResponse(res, error, "Saved audience could not be archived");
    }
  }
);

router.get(
  "/:id",
  requireAdminCampaignPermission("campaigns_read"),
  validateParams(idParams),
  async (req, res) => {
    try {
      res.json(await getAdministrativeCampaign(req.params.id));
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

router.patch(
  "/:id",
  requireAdminCampaignPermission("campaigns_write"),
  validateParams(idParams),
  validateBody(Joi.object({
    name: safeText.max(160),
    priority: Joi.number().integer().min(0).max(1_000),
    startAt: Joi.date().iso(),
    endAt: Joi.date().iso(),
    timezone: Joi.string().trim().max(64).pattern(/^[A-Za-z_+-]+(?:\/[A-Za-z0-9_+-]+)*$/),
    ownerId: objectId
  }).min(1)),
  async (req, res) => {
    try {
      const campaign = await updateAdministrativeCampaignDraft({
        campaignId: req.params.id,
        actorId: req.user.id,
        updates: req.body
      });
      await audit(req, "campaign.update", { campaignId: campaign._id, changes: req.body });
      res.json(campaign);
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

router.get(
  "/:id/preview",
  requireAdminCampaignPermission("campaigns_read"),
  validateParams(idParams),
  validateQuery(Joi.object({ revisionId: objectId })),
  async (req, res) => {
    try {
      res.json(await getAdministrativeCampaignPreview({
        campaignId: req.params.id,
        revisionId: req.query.revisionId
      }));
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

router.get(
  "/:id/revisions",
  requireAdminCampaignPermission("campaigns_read"),
  validateParams(idParams),
  async (req, res) => {
    try {
      res.json(await listAdministrativeCampaignRevisions(req.params.id));
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

router.get(
  "/:id/audit",
  requireAdminCampaignPermission("campaigns_read"),
  validateParams(idParams),
  validateQuery(Joi.object({
    page: Joi.number().integer().min(1).max(10_000).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20)
  })),
  async (req, res) => {
    try {
      await getAdministrativeCampaign(req.params.id);
      const filter = {
        resourceType: "admin_campaign",
        resourceId: req.params.id
      };
      const [items, total] = await Promise.all([
        AdminAuditLog.find(filter)
          .populate("adminId", "name email")
          .sort({ createdAt: -1 })
          .skip((req.query.page - 1) * req.query.limit)
          .limit(req.query.limit)
          .lean(),
        AdminAuditLog.countDocuments(filter)
      ]);
      res.json({
        items,
        pagination: {
          page: req.query.page,
          limit: req.query.limit,
          total,
          pages: Math.ceil(total / req.query.limit)
        }
      });
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

router.post(
  "/:id/revisions",
  requireAdminCampaignPermission("campaigns_write"),
  validateParams(idParams),
  validateBody(revisionSchema),
  async (req, res) => {
    try {
      await ensureDefaultAdministrativeCampaignPlacements();
      const revision = await createAdministrativeCampaignRevision({
        campaignId: req.params.id,
        actorId: req.user.id,
        changeSummary: req.body.changeSummary,
        revision: req.body
      });
      await audit(req, "campaign.revision.create", {
        campaignId: req.params.id,
        revisionId: revision._id,
        changes: { version: revision.version }
      });
      res.status(201).json(revision);
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

router.patch(
  "/:id/revisions/:revisionId",
  requireAdminCampaignPermission("campaigns_write"),
  validateParams(revisionParams),
  validateBody(revisionUpdateSchema, { noDefaults: true }),
  async (req, res) => {
    try {
      const revision = await updateAdministrativeCampaignDraftRevision({
        campaignId: req.params.id,
        revisionId: req.params.revisionId,
        actorId: req.user.id,
        updates: req.body
      });
      await audit(req, "campaign.revision.update", {
        campaignId: req.params.id,
        revisionId: revision._id,
        changes: Object.keys(req.body)
      });
      res.json(revision);
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

router.post(
  "/:id/revisions/:revisionId/restore",
  requireAdminCampaignPermission("campaigns_write"),
  validateParams(revisionParams),
  validateBody(Joi.object({ changeSummary: safeText.allow("").max(1_000) }).default({})),
  async (req, res) => {
    try {
      const revision = await restoreAdministrativeCampaignRevision({
        campaignId: req.params.id,
        sourceRevisionId: req.params.revisionId,
        actorId: req.user.id,
        changeSummary: req.body.changeSummary
      });
      await audit(req, "campaign.revision.restore", {
        campaignId: req.params.id,
        revisionId: revision._id,
        changes: { sourceRevisionId: req.params.revisionId, version: revision.version }
      });
      res.status(201).json(revision);
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

router.post(
  "/:id/publish",
  requireAdminCampaignPermission("campaigns_publish"),
  validateParams(idParams),
  validateBody(Joi.object({ revisionId: objectId.required() })),
  async (req, res) => {
    try {
      const result = await publishAdministrativeCampaignRevision({
        campaignId: req.params.id,
        revisionId: req.body.revisionId,
        actorId: req.user.id
      });
      await audit(req, "campaign.publish", {
        campaignId: req.params.id,
        revisionId: req.body.revisionId,
        changes: { status: result.campaign.status }
      });
      res.json(result);
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

router.post(
  "/:id/pause",
  requireAdminCampaignPermission("campaigns_publish"),
  validateParams(idParams),
  async (req, res) => {
    try {
      const campaign = await transitionAdministrativeCampaign({
        campaignId: req.params.id,
        toStatus: "paused",
        actorId: req.user.id
      });
      await audit(req, "campaign.pause", { campaignId: req.params.id, changes: { status: campaign.status } });
      res.json(campaign);
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

router.post(
  "/:id/resume",
  requireAdminCampaignPermission("campaigns_publish"),
  validateParams(idParams),
  async (req, res) => {
    try {
      const campaign = await resumeAdministrativeCampaign({
        campaignId: req.params.id,
        actorId: req.user.id
      });
      await audit(req, "campaign.resume", { campaignId: req.params.id, changes: { status: campaign.status } });
      res.json(campaign);
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

router.post(
  "/:id/archive",
  requireAdminCampaignPermission("campaigns_publish"),
  validateParams(idParams),
  async (req, res) => {
    try {
      const campaign = await transitionAdministrativeCampaign({
        campaignId: req.params.id,
        toStatus: "archived",
        actorId: req.user.id
      });
      await audit(req, "campaign.archive", { campaignId: req.params.id, changes: { status: campaign.status } });
      res.json(campaign);
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

router.post(
  "/:id/duplicate",
  requireAdminCampaignPermission("campaigns_write"),
  validateParams(idParams),
  validateBody(Joi.object({
    key: campaignKey.required(),
    name: safeText.max(160)
  })),
  async (req, res) => {
    try {
      const campaign = await duplicateAdministrativeCampaign({
        campaignId: req.params.id,
        actorId: req.user.id,
        key: req.body.key,
        name: req.body.name
      });
      await audit(req, "campaign.duplicate", {
        campaignId: campaign._id,
        changes: { sourceCampaignId: req.params.id, key: campaign.key }
      });
      res.status(201).json(campaign);
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

router.post(
  "/:id/emergency-stop",
  requireAdminCampaignPermission("campaigns_publish"),
  validateParams(idParams),
  async (req, res) => {
    try {
      const campaign = await stopAdministrativeCampaignEmergency({
        campaignId: req.params.id,
        actorId: req.user.id
      });
      await audit(req, "campaign.emergency_stop_individual", {
        campaignId: req.params.id,
        changes: { status: campaign.status, emergencyStopped: campaign.emergencyStopped }
      });
      res.json(campaign);
    } catch (error) {
      errorResponse(res, error);
    }
  }
);

export default router;
