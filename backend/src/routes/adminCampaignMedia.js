import { Router } from "express";
import path from "path";
import fs from "fs";
import Joi from "joi";
import auth from "../middleware/auth.js";
import { requireRole } from "../middleware/roles.js";
import { requireAdminCampaignPermission } from "../middleware/adminCampaignPermissions.js";
import { validateBody, validateParams, validateQuery } from "../middleware/validate.js";
import { createSafeUpload } from "../middleware/upload.js";
import { campaignMediaDirectory } from "../config/uploadPaths.js";
import AdminCampaignMedia from "../models/AdminCampaignMedia.js";
import { createCampaignMediaRecord, deleteCampaignMedia, getCampaignMediaUsage, mediaPublicUrl } from "../services/adminCampaignMedia.js";
import { recordAdminCampaignAudit } from "../services/adminCampaignAudit.js";

const router = Router();
const objectId = Joi.string().hex().length(24);
const uploader = createSafeUpload({
  destinationForFile: () => campaignMediaDirectory,
  limits: { fileSize: 10 * 1024 * 1024, files: 5 },
  publicImageVariants: true,
  publicImageVariantsForFile: () => true
});

function parseTags(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return String(value).split(",").map((tag) => tag.trim()).filter(Boolean);
  }
}

function serialize(media) {
  const value = media.toObject ? media.toObject() : media;
  return {
    ...value,
    urls: {
      original: mediaPublicUrl(value, "original"),
      small: mediaPublicUrl(value, "small"),
      medium: mediaPublicUrl(value, "medium"),
      large: mediaPublicUrl(value, "large")
    }
  };
}

router.use(auth, requireRole(["admin", "supervisor"]));

router.get("/", requireAdminCampaignPermission("campaigns_read"), validateQuery(Joi.object({
  page: Joi.number().integer().min(1).max(10_000).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
  q: Joi.string().trim().max(160).allow("").default(""),
  status: Joi.string().valid("draft", "ready", "archived"),
  tag: Joi.string().trim().max(40),
  sort: Joi.string().valid("newest", "oldest", "name").default("newest")
})), async (req, res) => {
  try {
    const filter = {};
    if (req.query.q) filter.$text = { $search: req.query.q };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.tag) filter.tags = req.query.tag.toLowerCase();
    const sort = req.query.sort === "oldest" ? { createdAt: 1 } : req.query.sort === "name" ? { name: 1 } : { createdAt: -1 };
    const [items, total] = await Promise.all([
      AdminCampaignMedia.find(filter).sort(sort).skip((req.query.page - 1) * req.query.limit).limit(req.query.limit).lean(),
      AdminCampaignMedia.countDocuments(filter)
    ]);
    res.json({ items: items.map(serialize), pagination: { page: req.query.page, limit: req.query.limit, total, pages: Math.ceil(total / req.query.limit) } });
  } catch (error) {
    res.status(500).json({ error: "تعذر تحميل مكتبة الوسائط.", code: "MEDIA_LIST_FAILED" });
  }
});

router.post("/", requireAdminCampaignPermission("campaigns_write"), uploader.array("files", 5), async (req, res) => {
  try {
    if (!req.files?.length) return res.status(400).json({ error: "اختر صورة واحدة على الأقل.", code: "MEDIA_REQUIRED" });
    const tags = parseTags(req.body.tags);
    const records = [];
    for (const file of req.files) {
      records.push(await createCampaignMediaRecord({
        file,
        actorId: req.user.id,
        metadata: { name: req.body.name, description: req.body.description, altText: req.body.altText, tags }
      }));
    }
    await recordAdminCampaignAudit(req, {
      action: "campaign.media.upload",
      changes: { mediaIds: records.map(({ _id }) => String(_id)), count: records.length }
    });
    res.status(201).json(records.map(serialize));
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : "تعذر رفع الوسائط.", code: error.code || "MEDIA_UPLOAD_FAILED" });
  }
});

router.get("/:id", requireAdminCampaignPermission("campaigns_read"), validateParams(Joi.object({ id: objectId.required() })), async (req, res) => {
  try {
    const media = await AdminCampaignMedia.findById(req.params.id).lean();
    if (!media) return res.status(404).json({ error: "الوسائط غير موجودة.", code: "MEDIA_NOT_FOUND" });
    res.json({ ...serialize(media), usage: await getCampaignMediaUsage(media._id) });
  } catch (error) {
    res.status(500).json({ error: "تعذر تحميل الوسائط.", code: "MEDIA_READ_FAILED" });
  }
});

router.get("/:id/file/:variant", requireAdminCampaignPermission("campaigns_read"), validateParams(Joi.object({
  id: objectId.required(),
  variant: Joi.string().valid("original", "small", "medium", "large").required()
})), async (req, res) => {
  try {
    const media = await AdminCampaignMedia.findById(req.params.id).lean();
    const filename = media?.variants?.[req.params.variant] || media?.variants?.original;
    if (!media || !filename) return res.status(404).json({ error: "الوسائط غير موجودة.", code: "MEDIA_NOT_FOUND" });
    const filePath = path.resolve(campaignMediaDirectory, filename);
    if (!filePath.startsWith(`${path.resolve(campaignMediaDirectory)}${path.sep}`)) {
      return res.status(400).json({ error: "مسار الوسائط غير صالح.", code: "MEDIA_PATH_INVALID" });
    }
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: "الملف غير موجود.", code: "MEDIA_FILE_NOT_FOUND" });
    res.setHeader("Cache-Control", "private, max-age=3600");
    return res.sendFile(filePath);
  } catch {
    res.status(500).json({ error: "تعذر عرض الوسائط.", code: "MEDIA_FILE_FAILED" });
  }
});

router.patch("/:id", requireAdminCampaignPermission("campaigns_write"), validateParams(Joi.object({ id: objectId.required() })),
  validateBody(Joi.object({
    name: Joi.string().trim().min(1).max(160),
    description: Joi.string().trim().max(1_000).allow(""),
    altText: Joi.string().trim().max(300).allow(""),
    tags: Joi.array().max(20).items(Joi.string().trim().lowercase().max(40)).unique()
  }).min(1)), async (req, res) => {
    try {
      const media = await AdminCampaignMedia.findOneAndUpdate(
        { _id: req.params.id, status: { $ne: "archived" } },
        { $set: req.body },
        { new: true, runValidators: true }
      );
      if (!media) return res.status(404).json({ error: "الوسائط غير موجودة أو مؤرشفة.", code: "MEDIA_NOT_FOUND" });
      await recordAdminCampaignAudit(req, {
        action: "campaign.media.update",
        changes: { mediaId: String(media._id), fields: Object.keys(req.body) }
      });
      res.json(serialize(media));
    } catch (error) {
      res.status(500).json({ error: "تعذر تحديث الوسائط.", code: "MEDIA_UPDATE_FAILED" });
    }
  });

router.post("/:id/archive", requireAdminCampaignPermission("campaigns_write"), validateParams(Joi.object({ id: objectId.required() })), async (req, res) => {
  try {
    const media = await AdminCampaignMedia.findByIdAndUpdate(req.params.id, { $set: { status: "archived" } }, { new: true });
    if (!media) return res.status(404).json({ error: "الوسائط غير موجودة.", code: "MEDIA_NOT_FOUND" });
    await recordAdminCampaignAudit(req, {
      action: "campaign.media.archive",
      changes: { mediaId: String(media._id) }
    });
    res.json(serialize(media));
  } catch {
    res.status(500).json({ error: "تعذر أرشفة الوسائط.", code: "MEDIA_ARCHIVE_FAILED" });
  }
});

router.delete("/:id", requireAdminCampaignPermission("campaigns_write"), validateParams(Joi.object({ id: objectId.required() })), async (req, res) => {
  try {
    await deleteCampaignMedia(req.params.id);
    await recordAdminCampaignAudit(req, {
      action: "campaign.media.delete",
      changes: { mediaId: req.params.id }
    });
    res.json({ ok: true });
  } catch (error) {
    const inUse = /مستخدمة/.test(error.message);
    res.status(inUse ? 409 : 500).json({ error: inUse ? error.message : "تعذر حذف الوسائط.", code: inUse ? "MEDIA_IN_USE" : "MEDIA_DELETE_FAILED" });
  }
});

export default router;
