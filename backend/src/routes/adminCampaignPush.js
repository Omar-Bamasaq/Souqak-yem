import { Router } from "express";
import Joi from "joi";
import auth from "../middleware/auth.js";
import { requireRole } from "../middleware/roles.js";
import { requireAdminCampaignPermission } from "../middleware/adminCampaignPermissions.js";
import rateLimit from "../middleware/rateLimit.js";
import { validateBody, validateParams, validateQuery } from "../middleware/validate.js";
import { recordAdminCampaignAudit } from "../services/adminCampaignAudit.js";
import {
  cancelAdministrativeCampaignPushJob,
  createAdministrativeCampaignPushJob,
  estimateAdministrativeCampaignPushAudience,
  getAdministrativeCampaignPushStatus,
  listAdministrativeCampaignPushJobs,
  sendAdministrativeCampaignPushTest
} from "../services/adminCampaignPush.js";

const router = Router();
const objectId = Joi.string().hex().length(24);

router.use(auth, requireRole(["admin", "supervisor"]));
router.use(rateLimit({
  windowMs: 60_000,
  max: 30,
  message: "تم تجاوز الحد المسموح لطلبات إشعارات الحملات."
}));

router.get(
  "/status",
  requireAdminCampaignPermission("campaigns_read"),
  (_req, res) => res.json(getAdministrativeCampaignPushStatus())
);

router.get(
  "/jobs",
  requireAdminCampaignPermission("campaigns_read"),
  validateQuery(Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(50).default(20)
  })),
  async (req, res) => {
    try {
      res.json(await listAdministrativeCampaignPushJobs(req.query));
    } catch (error) {
      console.error("Could not list administrative campaign push jobs", { name: error?.name || "Error" });
      res.status(500).json({ error: "تعذر تحميل سجل إرسال الحملات." });
    }
  }
);

router.get(
  "/estimate",
  requireAdminCampaignPermission("campaigns_read"),
  validateQuery(Joi.object({
    campaignId: Joi.string().hex().length(24).required(),
    revisionId: Joi.string().hex().length(24).required(),
    scheduledAt: Joi.date().iso().required()
  })),
  async (req, res) => {
    try {
      res.json(await estimateAdministrativeCampaignPushAudience(req.query));
    } catch (error) {
      if (error?.message?.startsWith("موعد ")
        || error?.message?.startsWith("Only ")
        || error?.message?.startsWith("Push campaign ")
        || error?.message?.startsWith("Push campaigns ")) {
        return res.status(400).json({ error: error.message });
      }
      console.error("Could not estimate administrative campaign push audience", { name: error?.name || "Error" });
      return res.status(500).json({ error: "تعذر تقدير جمهور الحملة." });
    }
  }
);

router.post(
  "/jobs",
  requireAdminCampaignPermission("campaigns_publish"),
  validateBody(Joi.object({
    campaignId: objectId.required(),
    revisionId: objectId.required(),
    scheduledAt: Joi.date().iso().required(),
    idempotencyKey: Joi.string().trim().min(16).max(128).pattern(/^[A-Za-z0-9_-]+$/).required()
  })),
  async (req, res) => {
    try {
      const job = await createAdministrativeCampaignPushJob({
        ...req.body,
        actorId: req.user.id
      });
      await recordAdminCampaignAudit(req, {
        action: "campaign_push_scheduled",
        campaignId: job.campaignId,
        revisionId: job.revisionId,
        changes: { jobId: String(job._id), scheduledAt: job.scheduledAt }
      });
      res.status(201).json({
        id: String(job._id),
        status: job.status,
        scheduledAt: job.scheduledAt,
        timezone: job.timezone
      });
    } catch (error) {
      if (error?.message?.startsWith("جدولة ")
        || error?.message?.startsWith("لا يمكن ")
        || error?.message?.startsWith("موعد ")
        || error?.message?.startsWith("مفتاح ")
        || error?.message?.startsWith("Only ")
        || error?.message?.startsWith("Push campaign ")
        || error?.message?.startsWith("Push campaigns ")) {
        return res.status(400).json({ error: error.message });
      }
      console.error("Could not schedule administrative campaign push", { name: error?.name || "Error" });
      return res.status(500).json({ error: "تعذر جدولة إشعار الحملة." });
    }
  }
);

router.post(
  "/test",
  requireAdminCampaignPermission("campaigns_publish"),
  validateBody(Joi.object({
    campaignId: objectId.required(),
    revisionId: objectId.required()
  })),
  async (req, res) => {
    try {
      const result = await sendAdministrativeCampaignPushTest({
        ...req.body,
        actorId: req.user.id
      });
      await recordAdminCampaignAudit(req, {
        action: "campaign_push_test",
        campaignId: req.body.campaignId,
        revisionId: req.body.revisionId,
        result: result.status === "provider_accepted" ? "success" : "failure",
        changes: { providerStatus: result.status }
      });
      res.json(result);
    } catch (error) {
      const expected = error?.message === "لا يوجد اشتراك متصفح نشط لحسابك لاستقبال الاختبار."
        || error?.message === "إيقاف الحملات الإداري الطارئ مفعّل."
        || error?.message?.startsWith("Only ")
        || error?.message?.startsWith("Push campaign ")
        || error?.message?.startsWith("Push campaigns ");
      if (!expected) console.error("Could not send administrative campaign push test", { name: error?.name || "Error" });
      res.status(expected ? 400 : 500).json({
        error: expected ? error.message : "تعذر إرسال اختبار إشعار الحملة."
      });
    }
  }
);

router.post(
  "/jobs/:id/cancel",
  requireAdminCampaignPermission("campaigns_publish"),
  validateParams(Joi.object({ id: objectId.required() })),
  async (req, res) => {
    try {
      const result = await cancelAdministrativeCampaignPushJob(req.params.id, req.user.id);
      await recordAdminCampaignAudit(req, {
        action: "campaign_push_cancelled",
        campaignId: null,
        changes: { jobId: result.id, status: result.status }
      });
      res.json(result);
    } catch (error) {
      if (error?.message === "إرسال الحملة غير موجود أو لم يعد قابلًا للإلغاء.") {
        return res.status(409).json({ error: error.message });
      }
      console.error("Could not cancel administrative campaign push", { name: error?.name || "Error" });
      return res.status(500).json({ error: "تعذر إلغاء إرسال الحملة." });
    }
  }
);

export default router;
