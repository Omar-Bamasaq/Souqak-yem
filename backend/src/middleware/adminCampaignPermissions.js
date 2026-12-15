import { hasAdminPermission } from "../config/adminPermissions.js";

export function requireAdminCampaignPermission(permission) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: "Unauthorized", code: "AUTH_REQUIRED" });
    if (req.user.role === "admin") return next();
    if (req.user.role !== "supervisor" || !hasAdminPermission(req.user, permission)) {
      return res.status(403).json({
        error: "لا تملك صلاحية إدارة حملات سوقك.",
        code: "CAMPAIGN_PERMISSION_REQUIRED"
      });
    }
    next();
  };
}
