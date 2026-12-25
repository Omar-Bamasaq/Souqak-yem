import { Router } from "express";
import Joi from "joi";
import auth from "../middleware/auth.js";
import { requireRole } from "../middleware/roles.js";
import { requireAdminCampaignPermission } from "../middleware/adminCampaignPermissions.js";
import { validateBody, validateParams, validateQuery } from "../middleware/validate.js";
import AdminCampaignTemplate from "../models/AdminCampaignTemplate.js";
import { SYSTEM_CAMPAIGN_TEMPLATES } from "../config/adminCampaignTemplates.js";
import { ADMIN_CAMPAIGN_TYPES } from "../config/adminCampaigns.js";
import { createAdministrativeCampaignDraft } from "../services/adminCampaignAdmin.js";
import { createAdministrativeCampaignRevision } from "../services/adminCampaignRevisions.js";
import { recordAdminCampaignAudit } from "../services/adminCampaignAudit.js";

const router = Router();
const objectId = Joi.string().hex().length(24);
const key = Joi.string().trim().lowercase().max(120).pattern(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/);
const safeText = Joi.string().trim().max(1_000).pattern(/^[^<>{}\u0000-\u001f]*$/u);
const snapshotSchema = Joi.object({
  content: Joi.object({
    title: safeText.max(160).required(),
    description: safeText.allow("").max(1_000),
    icon: Joi.string().allow(null).max(128),
    imageMediaId: objectId.allow(null)
  }).required(),
  design: Joi.object({
    theme: Joi.string().valid("light", "dark", "adaptive"),
    backgroundColor: Joi.string().allow(null).max(24),
    textColor: Joi.string().allow(null).max(24),
    accentColor: Joi.string().allow(null).max(24),
    layout: Joi.string().valid("standard", "compact", "hero", "modal", "notice"),
    textAlign: Joi.string().valid("right", "center", "left"),
    imageFit: Joi.string().valid("cover", "contain"),
    imagePosition: Joi.string().valid("right", "center", "left", "top", "bottom")
  }).default({}),
  cta: Joi.object({
    label: safeText.allow("").max(100),
    url: Joi.string().allow(null, "").max(2_048),
    kind: Joi.string().valid("internal", "external")
  }).default({}),
  links: Joi.array().max(20).items(Joi.object({
    label: safeText.required().max(100),
    url: Joi.string().max(2_048).required(),
    kind: Joi.string().valid("internal", "external").required()
  })).default([]),
  placements: Joi.array().min(1).max(20).unique().items(Joi.string().max(120)).required(),
  targeting: Joi.object({
    audience: Joi.string().valid("all", "guest", "authenticated").default("all"),
    categoryIds: Joi.array().max(100).items(objectId).unique().default([]),
    platforms: Joi.array().min(1).max(2).unique().items(Joi.string().valid("web", "native")).default(["web", "native"])
  }).default({}),
  frequency: Joi.object({ mode: Joi.string().valid("always").default("always") }).default({}),
  schedule: Joi.object({ mode: Joi.string().valid("campaign_window").default("campaign_window") }).default({})
});

function systemTemplate(template) {
  return {
    _id: `system:${template.key}`,
    key: template.key,
    name: template.name,
    description: template.description,
    type: template.type,
    category: template.category,
    isSystem: true,
    status: "active",
    snapshot: template.snapshot
  };
}

function customTemplate(template) {
  const value = template.toObject ? template.toObject() : template;
  return { ...value, isSystem: false };
}

router.use(auth, requireRole(["admin", "supervisor"]));

router.get("/", requireAdminCampaignPermission("campaigns_read"), validateQuery(Joi.object({
  page: Joi.number().integer().min(1).max(10_000).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
  q: Joi.string().trim().max(160).allow("").default(""),
  type: Joi.string().valid(...ADMIN_CAMPAIGN_TYPES),
  category: Joi.string().valid("update", "feature", "welcome", "popup", "banner", "category", "feed", "service", "notice", "maintenance", "seasonal", "fullscreen"),
  includeSystem: Joi.boolean().default(true)
})), async (req, res) => {
  try {
    const system = req.query.includeSystem
      ? SYSTEM_CAMPAIGN_TEMPLATES
        .filter((template) => (!req.query.type || template.type === req.query.type)
          && (!req.query.category || template.category === req.query.category)
          && (!req.query.q || `${template.name} ${template.description}`.toLowerCase().includes(req.query.q.toLowerCase())))
        .map(systemTemplate)
      : [];
    const filter = { status: "active" };
    if (req.query.type) filter.type = req.query.type;
    if (req.query.category) filter.category = req.query.category;
    if (req.query.q) filter.$text = { $search: req.query.q };
    const custom = await AdminCampaignTemplate.find(filter).sort({ updatedAt: -1 }).lean();
    const all = [...system, ...custom.map(customTemplate)];
    const start = (req.query.page - 1) * req.query.limit;
    res.json({
      items: all.slice(start, start + req.query.limit),
      pagination: { page: req.query.page, limit: req.query.limit, total: all.length, pages: Math.ceil(all.length / req.query.limit) }
    });
  } catch {
    res.status(500).json({ error: "تعذر تحميل القوالب.", code: "TEMPLATE_LIST_FAILED" });
  }
});

router.get("/:id", requireAdminCampaignPermission("campaigns_read"), validateParams(Joi.object({ id: Joi.alternatives().try(objectId, Joi.string().pattern(/^system:[a-z0-9.-]+$/)).required() })), async (req, res) => {
  try {
    if (String(req.params.id).startsWith("system:")) {
      const template = SYSTEM_CAMPAIGN_TEMPLATES.find(({ key }) => `system:${key}` === req.params.id);
      if (!template) return res.status(404).json({ error: "القالب غير موجود.", code: "TEMPLATE_NOT_FOUND" });
      return res.json(systemTemplate(template));
    }
    const template = await AdminCampaignTemplate.findById(req.params.id).lean();
    if (!template) return res.status(404).json({ error: "القالب غير موجود.", code: "TEMPLATE_NOT_FOUND" });
    res.json(customTemplate(template));
  } catch {
    res.status(500).json({ error: "تعذر تحميل القالب.", code: "TEMPLATE_READ_FAILED" });
  }
});

router.post("/", requireAdminCampaignPermission("campaigns_write"), validateBody(Joi.object({
  key,
  name: safeText.max(160).required(),
  description: safeText.allow("").max(1_000),
  type: Joi.string().valid(...ADMIN_CAMPAIGN_TYPES).required(),
  category: Joi.string().valid("update", "feature", "welcome", "popup", "banner", "category", "feed", "service", "notice", "maintenance", "seasonal", "fullscreen").required(),
  snapshot: snapshotSchema.required()
})), async (req, res) => {
  try {
    const template = await AdminCampaignTemplate.create({
      ...req.body,
      isSystem: false,
      createdBy: req.user.id,
      updatedBy: req.user.id
    });
    await recordAdminCampaignAudit(req, {
      action: "campaign.template.create",
      changes: { templateId: String(template._id), key: template.key, type: template.type }
    });
    res.status(201).json(customTemplate(template));
  } catch (error) {
    res.status(error.code === 11000 ? 409 : 500).json({ error: error.code === 11000 ? "مفتاح القالب مستخدم." : "تعذر إنشاء القالب.", code: error.code === 11000 ? "TEMPLATE_DUPLICATE" : "TEMPLATE_CREATE_FAILED" });
  }
});

router.patch("/:id", requireAdminCampaignPermission("campaigns_write"), validateParams(Joi.object({ id: objectId.required() })),
  validateBody(Joi.object({
    name: safeText.max(160),
    description: safeText.allow("").max(1_000),
    type: Joi.string().valid(...ADMIN_CAMPAIGN_TYPES),
    category: Joi.string().valid("update", "feature", "welcome", "popup", "banner", "category", "feed", "service", "notice", "maintenance", "seasonal", "fullscreen"),
    status: Joi.string().valid("active", "archived"),
    snapshot: snapshotSchema
  }).min(1)), async (req, res) => {
    try {
      const template = await AdminCampaignTemplate.findOneAndUpdate(
        { _id: req.params.id, isSystem: false },
        { $set: { ...req.body, updatedBy: req.user.id } },
        { new: true, runValidators: true }
      );
      if (!template) return res.status(404).json({ error: "القالب المخصص غير موجود.", code: "TEMPLATE_NOT_FOUND" });
      await recordAdminCampaignAudit(req, {
        action: "campaign.template.update",
        changes: { templateId: String(template._id), fields: Object.keys(req.body) }
      });
      res.json(customTemplate(template));
    } catch {
      res.status(500).json({ error: "تعذر تحديث القالب.", code: "TEMPLATE_UPDATE_FAILED" });
    }
  });

router.post("/:id/duplicate", requireAdminCampaignPermission("campaigns_write"), validateParams(Joi.object({ id: objectId.required() })),
  validateBody(Joi.object({ key, name: safeText.max(160) })), async (req, res) => {
    try {
      const source = await AdminCampaignTemplate.findById(req.params.id).lean();
      if (!source) return res.status(404).json({ error: "القالب غير موجود.", code: "TEMPLATE_NOT_FOUND" });
      const template = await AdminCampaignTemplate.create({
        key: req.body.key,
        name: req.body.name || `${source.name} - نسخة`,
        description: source.description,
        type: source.type,
        category: source.category,
        status: "active",
        snapshot: source.snapshot,
        isSystem: false,
        createdBy: req.user.id,
        updatedBy: req.user.id
      });
      await recordAdminCampaignAudit(req, {
        action: "campaign.template.duplicate",
        changes: { sourceTemplateId: req.params.id, templateId: String(template._id), key: template.key }
      });
      res.status(201).json(customTemplate(template));
    } catch (error) {
      res.status(error.code === 11000 ? 409 : 500).json({ error: error.code === 11000 ? "مفتاح القالب مستخدم." : "تعذر نسخ القالب.", code: error.code === 11000 ? "TEMPLATE_DUPLICATE" : "TEMPLATE_COPY_FAILED" });
    }
  });

router.post("/:id/archive", requireAdminCampaignPermission("campaigns_write"), validateParams(Joi.object({ id: objectId.required() })), async (req, res) => {
  try {
    const template = await AdminCampaignTemplate.findOneAndUpdate(
      { _id: req.params.id, isSystem: false },
      { $set: { status: "archived", updatedBy: req.user.id } },
      { new: true }
    );
    if (!template) return res.status(404).json({ error: "القالب المخصص غير موجود.", code: "TEMPLATE_NOT_FOUND" });
    await recordAdminCampaignAudit(req, {
      action: "campaign.template.archive",
      changes: { templateId: String(template._id) }
    });
    res.json(customTemplate(template));
  } catch {
    res.status(500).json({ error: "تعذر أرشفة القالب.", code: "TEMPLATE_ARCHIVE_FAILED" });
  }
});

router.post("/:id/create-campaign", requireAdminCampaignPermission("campaigns_write"), validateParams(Joi.object({ id: Joi.alternatives().try(objectId, Joi.string().pattern(/^system:[a-z0-9.-]+$/)).required() })),
  validateBody(Joi.object({
    key,
    name: safeText.max(160).required(),
    startAt: Joi.date().iso().required(),
    endAt: Joi.date().iso().greater(Joi.ref("startAt")).required(),
    timezone: Joi.string().trim().max(64).required(),
    ownerId: objectId
  })), async (req, res) => {
    try {
      let template;
      if (String(req.params.id).startsWith("system:")) {
        const source = SYSTEM_CAMPAIGN_TEMPLATES.find(({ key: templateKey }) => `system:${templateKey}` === req.params.id);
        if (!source) return res.status(404).json({ error: "القالب غير موجود.", code: "TEMPLATE_NOT_FOUND" });
        template = source;
      } else {
        template = await AdminCampaignTemplate.findById(req.params.id).lean();
        if (!template || template.status !== "active") return res.status(404).json({ error: "القالب غير موجود أو مؤرشف.", code: "TEMPLATE_NOT_FOUND" });
      }
      const campaign = await createAdministrativeCampaignDraft({
        actorId: req.user.id,
        input: { ...req.body, type: template.type }
      });
      const snapshot = template.snapshot;
      const revision = await createAdministrativeCampaignRevision({
        campaignId: campaign._id,
        actorId: req.user.id,
        changeSummary: `أنشئت من قالب ${template.name}`,
        revision: {
          ...snapshot,
          campaignType: template.type
        }
      });
      await recordAdminCampaignAudit(req, {
        action: "campaign.template.create_campaign",
        campaignId: campaign._id,
        revisionId: revision._id,
        changes: { templateId: req.params.id, key: campaign.key }
      });
      res.status(201).json({ campaign, revision });
    } catch (error) {
      res.status(error.code === 11000 ? 409 : 500).json({ error: error.code === 11000 ? "مفتاح الحملة مستخدم." : "تعذر إنشاء الحملة من القالب.", code: error.code === 11000 ? "CAMPAIGN_DUPLICATE" : "TEMPLATE_CAMPAIGN_FAILED" });
    }
  });

export default router;
