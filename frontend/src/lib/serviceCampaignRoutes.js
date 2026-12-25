const SERVICE_CAMPAIGN_ROUTES = Object.freeze([
  { key: "service.secure-deal", paths: ["/secure-deal-explanation"] },
  { key: "service.store", paths: ["/seller/store/create"] },
  { key: "service.family-production", paths: ["/family-production/register"] },
  { key: "service.wallet-services", paths: ["/wallet-services"] },
  { key: "service.verification", paths: ["/seller/verification"] },
  { key: "service.seller-services", paths: ["/seller/subscriptions"] },
  { key: "service.wallet", paths: ["/wallet"] },
  { key: "service.referrals", paths: ["/referrals"] },
  { key: "service.auctions", paths: ["/auctions", "/auctions/new", "/my-auctions"], prefixes: ["/auctions/"] },
  {
    key: "service.quote-requests",
    paths: ["/quote-requests", "/quote-requests/new", "/my-quote-requests", "/my-quote-offers"],
    prefixes: ["/quote-requests/"]
  }
]);

export const PAID_PROMOTION_PATHS = Object.freeze([
  "/seller/featured-ad",
  "/seller/feature-ad"
]);

export function getServiceCampaignPlacement(pathname) {
  return SERVICE_CAMPAIGN_ROUTES.find(({ paths, prefixes = [] }) =>
    paths.includes(pathname) || prefixes.some((prefix) => pathname.startsWith(prefix))
  )?.key || null;
}

export function isPaidPromotionPath(pathname) {
  return PAID_PROMOTION_PATHS.includes(pathname);
}

export { SERVICE_CAMPAIGN_ROUTES };
