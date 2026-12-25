import AdminAuditLog from "../models/AdminAuditLog.js";

export async function recordAdminCampaignAudit(req, {
  action,
  campaignId = null,
  revisionId = null,
  result = "success",
  changes = {}
}) {
  if (!req.user?.id) throw new Error("Administrative campaign audit requires an authenticated actor.");
  await AdminAuditLog.create({
    adminId: req.user.id,
    action,
    method: req.method,
    route: `${req.baseUrl}${req.path}`,
    params: req.params || {},
    query: req.query || {},
    body: req.body || {},
    ip: req.ip,
    resourceType: "admin_campaign",
    resourceId: campaignId ? String(campaignId) : null,
    revisionId: revisionId ? String(revisionId) : null,
    result,
    changes
  });
}
