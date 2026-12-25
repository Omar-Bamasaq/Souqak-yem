const campaignSubpages = new Set([
  "analytics",
  "attention-settings",
  "audiences",
  "calendar",
  "experiments",
  "placements",
  "push",
  "sequences"
]);

export const isAdminCampaignPath = (pathname) => (
  pathname === "/admin/campaigns"
  || pathname.startsWith("/admin/campaigns/")
  || pathname === "/admin/campaign-media"
  || pathname === "/admin/campaign-templates"
);

export const isCampaignDashboardPath = (pathname) => {
  const normalizedPath = pathname.replace(/\/+$/, "") || "/";
  if (normalizedPath === "/admin/campaigns" || normalizedPath === "/admin/campaigns/new") {
    return true;
  }

  const match = normalizedPath.match(/^\/admin\/campaigns\/([^/]+)(?:\/edit)?$/);
  return Boolean(match && !campaignSubpages.has(match[1]));
};
