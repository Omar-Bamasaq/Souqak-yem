export const ADMIN_CAMPAIGN_TYPES = Object.freeze([
  "popup",
  "banner",
  "inline",
  "feed",
  "notice",
  "fullscreen",
  "service_card",
  "push",
  "welcome",
  "seasonal",
  "feature_launch"
]);

export const ADMIN_CAMPAIGN_STATUSES = Object.freeze([
  "draft",
  "scheduled",
  "published",
  "paused",
  "ended",
  "archived"
]);

export const ADMIN_CAMPAIGN_PLACEMENT_TYPES = Object.freeze([...ADMIN_CAMPAIGN_TYPES]);

export const ADMIN_CAMPAIGN_ILLUSTRATIONS = Object.freeze([
  "secure-deal",
  "store",
  "family-production",
  "wallet-services",
  "verification",
  "seller-services",
  "wallet",
  "referrals",
  "auctions",
  "quote-requests"
]);

const serviceCampaignPlacements = ADMIN_CAMPAIGN_ILLUSTRATIONS.map((key) => ({
  key: `service.${key}`,
  channel: "web",
  surface: "service",
  client: "web",
  layout: "card",
  allowedTypes: ["service_card"],
  maxPerPage: 1,
  popupPolicy: "blocked"
}));

export const ADMIN_CAMPAIGN_PLACEMENTS = Object.freeze([
  {
    key: "home.hero",
    channel: "web",
    surface: "home",
    client: "web",
    layout: "hero",
    allowedTypes: ["banner"],
    maxPerPage: 1,
    popupPolicy: "blocked"
  },
  {
    key: "home.services",
    channel: "both",
    surface: "home",
    client: "both",
    layout: "carousel",
    allowedTypes: ["service_card", "banner"],
    maxPerPage: 1,
    popupPolicy: "blocked"
  },
  {
    key: "home.partner",
    channel: "both",
    surface: "home",
    client: "both",
    layout: "card",
    allowedTypes: ["service_card"],
    maxPerPage: 2,
    popupPolicy: "blocked"
  },
  {
    key: "home.feed",
    channel: "both",
    surface: "home",
    client: "both",
    layout: "feed",
    allowedTypes: ["feed", "inline", "service_card"],
    maxPerPage: 2,
    popupPolicy: "blocked"
  },
  {
    key: "push.web",
    channel: "web",
    surface: "push",
    client: "web",
    layout: "notice",
    allowedTypes: ["push"],
    maxPerPage: 1,
    popupPolicy: "blocked"
  },
  {
    key: "push.native",
    channel: "native",
    surface: "push",
    client: "native",
    layout: "notice",
    allowedTypes: ["push"],
    maxPerPage: 1,
    popupPolicy: "blocked"
  },
  {
    key: "category.top",
    channel: "both",
    surface: "category",
    client: "both",
    layout: "top",
    allowedTypes: ["banner", "notice"],
    maxPerPage: 1,
    popupPolicy: "blocked"
  },
  {
    key: "category.subcategory",
    channel: "both",
    surface: "category",
    client: "both",
    layout: "top",
    allowedTypes: ["banner", "notice"],
    maxPerPage: 1,
    popupPolicy: "blocked"
  },
  {
    key: "category.feed",
    channel: "both",
    surface: "category",
    client: "both",
    layout: "feed",
    allowedTypes: ["feed", "inline"],
    maxPerPage: 2,
    popupPolicy: "blocked"
  },
  {
    key: "search.feed",
    channel: "both",
    surface: "search",
    client: "both",
    layout: "feed",
    allowedTypes: ["feed", "inline"],
    maxPerPage: 2,
    popupPolicy: "blocked"
  },
  {
    key: "global.notice",
    channel: "both",
    surface: "global",
    client: "both",
    layout: "notice",
    allowedTypes: ["notice"],
    maxPerPage: 1,
    popupPolicy: "blocked"
  },
  {
    key: "service.detail",
    channel: "both",
    surface: "service",
    client: "both",
    layout: "card",
    allowedTypes: ["service_card", "banner"],
    maxPerPage: 1,
    popupPolicy: "blocked"
  },
  {
    key: "popup.home",
    channel: "both",
    surface: "home",
    client: "both",
    layout: "modal",
    allowedTypes: ["popup"],
    maxPerPage: 1,
    popupPolicy: "single"
  },
  {
    key: "popup.category",
    channel: "both",
    surface: "category",
    client: "both",
    layout: "modal",
    allowedTypes: ["popup"],
    maxPerPage: 1,
    popupPolicy: "single"
  },
  {
    key: "popup.search",
    channel: "both",
    surface: "search",
    client: "both",
    layout: "modal",
    allowedTypes: ["popup"],
    maxPerPage: 1,
    popupPolicy: "single"
  },
  {
    key: "app.launch",
    channel: "native",
    surface: "app",
    client: "native",
    layout: "fullscreen",
    allowedTypes: ["fullscreen", "feature_launch", "welcome"],
    maxPerPage: 1,
    popupPolicy: "single"
  },
  {
    key: "web.session",
    channel: "web",
    surface: "web",
    client: "web",
    layout: "fullscreen",
    allowedTypes: ["fullscreen", "feature_launch", "welcome"],
    maxPerPage: 1,
    popupPolicy: "single"
  },
  ...serviceCampaignPlacements
]);
